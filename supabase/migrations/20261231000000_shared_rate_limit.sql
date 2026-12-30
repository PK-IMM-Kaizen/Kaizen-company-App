-- O1–O3: rate limit bersama lintas instance Vercel (sebelumnya hanya di memori per instance).
-- Penghitung disimpan di Postgres. Kunci berisi hash SHA-256, bukan IP atau email mentah.
--   * public.rate_limit_hit(): batas umum (DAD, burst login, trigger aspirasi).
--   * public.rate_limit_reserve() / release() / commit() / reset(): batas kegagalan login (atomik).
--   Semua fungsi hanya untuk service_role.
--   * Trigger aspirations: membatasi insert publik lewat REST (O2) per IP dan secara global.
-- Idempoten. Rollback: supabase/rollback/20261231000000_down.sql

create schema if not exists private;

create table if not exists private.rate_limit_counters (
    key text primary key,
    window_start timestamptz not null,
    hits integer not null
);
alter table private.rate_limit_counters enable row level security;
revoke all on table private.rate_limit_counters from public, anon, authenticated;

-- Menambah satu hit pada kunci dan mengembalikan true bila masih dalam batas.
-- Atomik: upsert mengunci baris, jadi permintaan paralel tidak bisa melewati batas.
create or replace function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_hits integer;
begin
    if p_key is null or length(p_key) = 0 or length(p_key) > 200
       or p_max is null or p_max < 1
       or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
        raise exception 'rate_limit_hit: argumen tidak valid';
    end if;

    insert into private.rate_limit_counters as c (key, window_start, hits)
    values (p_key, now(), 1)
    on conflict (key) do update
        set window_start = case when c.window_start <= now() - make_interval(secs => p_window_seconds)
                                then now() else c.window_start end,
            hits = case when c.window_start <= now() - make_interval(secs => p_window_seconds)
                        then 1 else c.hits + 1 end
    returning c.hits into v_hits;

    -- Pembersihan ringan: sekitar 1 dari 100 panggilan menghapus kunci yang sudah basi.
    if random() < 0.01 then
        delete from private.rate_limit_counters where window_start < now() - interval '1 day';
    end if;

    return v_hits <= p_max;
end;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- Login (B1, M1): satu percobaan login memesan satu slot di penghitung IP dan (bila ada) email SEBELUM
-- autentikasi, secara atomik, sehingga permintaan paralel tidak bisa melewati batas. Sesudah autentikasi:
--   * ditolak (password salah / tanpa role)  -> rate_limit_commit: slot tetap terhitung sampai jendela habis;
--   * berhasil atau gangguan layanan          -> rate_limit_release: slot dikembalikan.
-- Proses yang mati sebelum menyelesaikan: slot tetap terhitung sampai jendela habis (tidak permanen).
-- ID reservasi acak (uuid v4), hanya diketahui proses server pemesannya; fungsi hanya untuk service_role.
create table if not exists private.rate_limit_reservations (
    id uuid primary key default gen_random_uuid(),
    ip_key text not null,
    ip_window_start timestamptz not null,
    email_key text,
    email_window_start timestamptz,
    expires_at timestamptz not null
);
alter table private.rate_limit_reservations enable row level security;
revoke all on table private.rate_limit_reservations from public, anon, authenticated;

-- Mengembalikan id reservasi, atau null bila salah satu batas sudah tercapai (tidak ada yang ditambah).
create or replace function public.rate_limit_reserve(
    p_ip_key text, p_ip_max integer, p_email_key text, p_email_max integer, p_window_seconds integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_cutoff timestamptz;
    v_ip private.rate_limit_counters;
    v_email private.rate_limit_counters;
    v_id uuid;
begin
    if p_ip_key is null or length(p_ip_key) = 0 or length(p_ip_key) > 200
       or p_ip_max is null or p_ip_max < 1
       or (p_email_key is not null and (length(p_email_key) = 0 or length(p_email_key) > 200
                                        or p_email_max is null or p_email_max < 1 or p_email_key = p_ip_key))
       or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
        raise exception 'rate_limit_reserve: argumen tidak valid';
    end if;
    v_cutoff := now() - make_interval(secs => p_window_seconds);

    insert into private.rate_limit_counters (key, window_start, hits)
    select k, now(), 0 from unnest(array[p_ip_key, p_email_key]) as k where k is not null
    on conflict (key) do nothing;

    -- Kunci baris dengan urutan tetap agar dua reservasi paralel tidak saling deadlock.
    perform 1 from private.rate_limit_counters c
     where c.key in (p_ip_key, p_email_key) order by c.key for update;

    update private.rate_limit_counters c set window_start = now(), hits = 0
     where c.key in (p_ip_key, p_email_key) and c.window_start <= v_cutoff;

    select * into v_ip from private.rate_limit_counters c where c.key = p_ip_key;
    if p_email_key is not null then
        select * into v_email from private.rate_limit_counters c where c.key = p_email_key;
    end if;

    if v_ip.hits >= p_ip_max or (p_email_key is not null and v_email.hits >= p_email_max) then
        return null;
    end if;

    update private.rate_limit_counters c set hits = c.hits + 1 where c.key in (p_ip_key, p_email_key);
    insert into private.rate_limit_reservations (ip_key, ip_window_start, email_key, email_window_start, expires_at)
    values (p_ip_key, v_ip.window_start, p_email_key, v_email.window_start, now() + make_interval(secs => p_window_seconds))
    returning id into v_id;

    if random() < 0.01 then
        delete from private.rate_limit_reservations r where r.expires_at < now();
        delete from private.rate_limit_counters c where c.window_start < now() - interval '1 day';
    end if;

    return v_id;
end;
$$;

-- Mengembalikan slot. Idempoten: reservasi dihapus saat dilepas, jadi panggilan kedua tidak mengurangi lagi.
-- Hanya mengurangi jendela yang sama dengan saat memesan; reservasi kedaluwarsa tidak berpengaruh.
create or replace function public.rate_limit_release(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    r private.rate_limit_reservations;
begin
    delete from private.rate_limit_reservations x
     where x.id = p_id and x.expires_at > now()
    returning * into r;
    if not found then
        return false;
    end if;
    update private.rate_limit_counters c set hits = greatest(c.hits - 1, 0)
     where (c.key = r.ip_key and c.window_start = r.ip_window_start)
        or (c.key = r.email_key and c.window_start = r.email_window_start);
    return true;
end;
$$;

-- Menetapkan slot sebagai kegagalan: reservasi dihapus sehingga tidak bisa dilepas lagi.
create or replace function public.rate_limit_commit(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from private.rate_limit_reservations x where x.id = p_id;
    return found;
end;
$$;

-- Menghapus penghitung satu kunci (dipakai untuk email setelah login berhasil).
create or replace function public.rate_limit_reset(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if p_key is null or length(p_key) = 0 or length(p_key) > 200 then
        raise exception 'rate_limit_reset: argumen tidak valid';
    end if;
    delete from private.rate_limit_counters where key = p_key;
end;
$$;

revoke all on function public.rate_limit_reserve(text, integer, text, integer, integer) from public, anon, authenticated;
revoke all on function public.rate_limit_release(uuid) from public, anon, authenticated;
revoke all on function public.rate_limit_commit(uuid) from public, anon, authenticated;
revoke all on function public.rate_limit_reset(text) from public, anon, authenticated;
grant execute on function public.rate_limit_reserve(text, integer, text, integer, integer) to service_role;
grant execute on function public.rate_limit_release(uuid) to service_role;
grant execute on function public.rate_limit_commit(uuid) to service_role;
grant execute on function public.rate_limit_reset(text) to service_role;

-- O2: insert aspirasi publik dibatasi 5 per 10 menit per IP dan 300 per jam secara global.
-- IP hanya diambil dari cf-connecting-ip, yang diisi Cloudflare di depan API Supabase. x-real-ip dan
-- x-forwarded-for TIDAK dipakai: Cloudflare meneruskan nilai kiriman klien (XFF di-append), jadi entri
-- pertamanya bisa dipalsukan untuk melewati batas per IP. Nilai harus berupa alamat IP yang valid
-- (dinormalkan dengan host(inet)); bila tidak ada, kosong, atau malformed, hanya batas global berlaku
-- (agar semua pengirim tidak berbagi satu kunci "unknown"). Admin tidak dibatasi.
create or replace function private.aspirations_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_headers json;
    v_ip text;
begin
    if (select private.is_admin()) then
        return new;
    end if;

    begin
        v_headers := nullif(current_setting('request.headers', true), '')::json;
    exception when others then
        v_headers := null;
    end;
    begin
        v_ip := host(nullif(trim(left(v_headers ->> 'cf-connecting-ip', 64)), '')::inet);
    exception when others then
        v_ip := null;
    end;

    if v_ip is not null and not public.rate_limit_hit(
        'aspirasi-ip:' || encode(sha256(convert_to(v_ip, 'UTF8')), 'hex'), 5, 600
    ) then
        raise exception 'Terlalu banyak aspirasi dari jaringan ini. Coba lagi dalam 10 menit.'
            using errcode = 'P0001';
    end if;

    if not public.rate_limit_hit('aspirasi-global', 300, 3600) then
        raise exception 'Kotak aspirasi sedang menerima terlalu banyak pesan. Coba lagi nanti.'
            using errcode = 'P0001';
    end if;

    return new;
end;
$$;

revoke all on function private.aspirations_rate_limit() from public, anon, authenticated;

drop trigger if exists aspirations_rate_limit on public.aspirations;
create trigger aspirations_rate_limit
    before insert on public.aspirations
    for each row execute function private.aspirations_rate_limit();
