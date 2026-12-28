-- =============================================================================
-- Guard role akun baru + batas input aspirasi
-- =============================================================================
-- Masalah: pendaftaran akun publik Supabase aktif (disable_signup: false). Definisi tabel
-- public.profiles dan trigger pembuat profil (mis. handle_new_user) TIDAK ada di repo, jadi
-- role apa yang diterima akun yang mendaftar sendiri belum diketahui. Kalau default kolom
-- atau trigger mengisi 'admin', siapa pun yang mendaftar langsung menjadi admin di RLS.
--
-- Perbaikan (tidak bergantung pada isi trigger produksi):
--   * Hapus default kolom profiles.role dan izinkan null.
--   * Trigger BEFORE INSERT/UPDATE: role hanya boleh diisi oleh service role (/api/users)
--     atau oleh owner database (SQL Editor / migrasi). Dari jalur lain (termasuk trigger
--     pendaftaran yang dijalankan Supabase Auth), role baru dipaksa null = tanpa akses dashboard.
--   * aspirations: batas panjang teks di policy insert publik, created_at default now().
--
-- URUTAN WAJIB: jalankan SEBELUM deploy kode baru (form aspirasi baru tidak mengirim created_at
-- dan bergantung pada default di sini). Aman bagi kode lama. Aman dijalankan berulang.
-- Urutan lengkap: migrasi ini -> deploy kode -> 20261228000100_dad_server_registration.sql.
-- Tidak mengubah baris yang sudah ada. Akun yang SUDAH terlanjur mendapat role lewat
-- pendaftaran sendiri tidak diubah: periksa dengan supabase/audit/03_role_escalation_check.sql.
-- Bergantung pada 20261210000000_security_hardening.sql (schema private, policy aspirations).
-- =============================================================================

begin;

alter table public.profiles alter column role drop default;

do $$
begin
    if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'profiles'
          and column_name = 'role' and is_nullable = 'NO'
    ) then
        execute 'alter table public.profiles alter column role drop not null';
    end if;
end
$$;

create or replace function private.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    -- session_user tetap login asli walau di dalam fungsi SECURITY DEFINER:
    -- postgres/supabase_admin = SQL Editor atau migrasi; supabase_auth_admin = Supabase Auth;
    -- authenticator = PostgREST (role dari JWT di request.jwt.claims).
    trusted boolean := session_user in ('postgres', 'supabase_admin')
        or coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', '') = 'service_role';
begin
    if trusted then
        return new;
    end if;
    if tg_op = 'INSERT' then
        new.role := null;
    elsif new.role is distinct from old.role then
        raise exception 'profiles.role hanya boleh diubah oleh superadmin lewat /api/users'
            using errcode = '42501';
    end if;
    return new;
end
$$;

revoke all on function private.guard_profile_role() from public;

drop trigger if exists guard_profile_role on public.profiles;
create trigger guard_profile_role
    before insert or update on public.profiles
    for each row execute function private.guard_profile_role();

-- Aspirasi publik: batasi ukuran supaya tabel tidak bisa dibanjiri pesan raksasa.
alter table public.aspirations alter column created_at set default now();

drop policy if exists "aspirations: public submit" on public.aspirations;
create policy "aspirations: public submit" on public.aspirations for insert to anon, authenticated
    with check (
        (select private.is_admin())
        or (
            status = 'unread'
            and coalesce(admin_note, '') = ''
            and char_length(coalesce(nama, '')) <= 100
            and char_length(coalesce(kategori, '')) <= 50
            and char_length(coalesce(pesan, '')) between 1 and 2000
        )
    );

commit;
