-- O1–O3: rate limit bersama lintas instance Vercel (sebelumnya hanya di memori per instance).
-- Penghitung disimpan di Postgres. Kunci berisi hash SHA-256, bukan IP atau email mentah.
--   * public.rate_limit_hit() / rate_limit_peek() / rate_limit_reset(): dipanggil route server (login, DAD)
--     lewat service role saja.
--   * Trigger aspirations: membatasi insert publik lewat REST (O2) per IP dan secara global.
-- Idempoten. Rollback: supabase/rollback/20261229000000_down.sql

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

-- Login (B1): kegagalan dihitung dengan rate_limit_hit SETELAH autentikasi ditolak; sebelum autentikasi
-- route hanya memeriksa dengan rate_limit_peek, sehingga login berhasil tidak menambah penghitung.
-- true = masih boleh mencoba (kurang dari p_max kegagalan dalam jendela aktif, atau jendela sudah lewat).
create or replace function public.rate_limit_peek(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_allowed boolean;
begin
    if p_key is null or length(p_key) = 0 or length(p_key) > 200
       or p_max is null or p_max < 1
       or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
        raise exception 'rate_limit_peek: argumen tidak valid';
    end if;

    select c.hits < p_max or c.window_start <= now() - make_interval(secs => p_window_seconds)
      into v_allowed
      from private.rate_limit_counters c
     where c.key = p_key;

    return coalesce(v_allowed, true);
end;
$$;

-- Menghapus penghitung satu kunci (dipakai setelah login berhasil).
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

revoke all on function public.rate_limit_peek(text, integer, integer) from public, anon, authenticated;
revoke all on function public.rate_limit_reset(text) from public, anon, authenticated;
grant execute on function public.rate_limit_peek(text, integer, integer) to service_role;
grant execute on function public.rate_limit_reset(text) to service_role;

-- O2: insert aspirasi publik dibatasi 5 per 10 menit per IP dan 60 per jam secara global.
-- IP diambil dari header yang diteruskan PostgREST. Bila tidak ada IP, hanya batas global berlaku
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
    v_ip := nullif(trim(coalesce(
        v_headers ->> 'cf-connecting-ip',
        v_headers ->> 'x-real-ip',
        split_part(v_headers ->> 'x-forwarded-for', ',', 1)
    )), '');

    if v_ip is not null and not public.rate_limit_hit(
        'aspirasi-ip:' || encode(sha256(convert_to(left(v_ip, 64), 'UTF8')), 'hex'), 5, 600
    ) then
        raise exception 'Terlalu banyak aspirasi dari jaringan ini. Coba lagi dalam 10 menit.'
            using errcode = 'P0001';
    end if;

    if not public.rate_limit_hit('aspirasi-global', 60, 3600) then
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
