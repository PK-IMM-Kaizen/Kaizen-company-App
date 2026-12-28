-- =============================================================================
-- S1 + S6 (audit SUPABASE_SECURITY_AUDIT.md): hardening trigger pendaftaran akun
-- =============================================================================
-- DRAFT — belum disetujui. Jalankan manual di SQL Editor hanya setelah disetujui.
--
-- Kondisi produksi (audit 28 Des 2026):
--   * public.handle_new_user() mengisi role = 'admin' untuk setiap akun baru. Saat ini
--     dinetralkan oleh trigger guard_profile_role (migrasi 20261228000000), tetapi sumbernya
--     masih berbahaya bila guard suatu saat hilang.
--   * SECURITY DEFINER tanpa search_path (lint 0011) dan bisa dieksekusi anon/authenticated
--     lewat /rest/v1/rpc/handle_new_user (lint 0028/0029).
--
-- Perbaikan: role tidak diisi (null = tanpa akses dashboard; superadmin mengisinya lewat
-- /api/users), search_path dikunci, EXECUTE dicabut dari PUBLIC/anon/authenticated.
-- Trigger on_auth_user_created tidak disentuh: hak EXECUTE fungsi trigger hanya diperiksa
-- saat CREATE TRIGGER, bukan setiap kali trigger berjalan.
--
-- Dampak aplikasi: tidak ada. /api/users sudah memakai upsert role setelah createUser.
-- Kolom profiles.superadmin (NOT NULL, default 'admin') tetap terisi oleh default-nya.
-- Aman dijalankan berulang. Tidak mengubah baris yang sudah ada.
-- Bergantung pada 20261228000000_profile_role_guard.sql.
-- =============================================================================

begin;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, email)
    values (new.id, new.email)
    on conflict (id) do nothing;
    return new;
end
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

commit;
