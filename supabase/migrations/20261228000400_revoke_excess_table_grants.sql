-- =============================================================================
-- S9 (audit SUPABASE_SECURITY_AUDIT.md): cabut grant tabel yang tidak dipakai API
-- =============================================================================
-- DRAFT — belum disetujui. Jalankan manual di SQL Editor hanya setelah disetujui.
--
-- anon dan authenticated punya TRUNCATE, TRIGGER, REFERENCES, MAINTAIN di semua tabel public.
-- PostgREST (Data API) tidak pernah memakai hak ini, dan TRUNCATE tidak dibatasi RLS.
-- SELECT/INSERT/UPDATE/DELETE tidak disentuh: aksesnya tetap diatur RLS seperti sekarang.
-- service_role tidak disentuh.
--
-- Default privileges ikut diubah agar tabel baru yang dibuat role postgres tidak mendapat
-- hak ini lagi. Tabel baru yang dibuat role lain (mis. supabase_admin) tidak tercakup.
--
-- Dampak aplikasi: tidak ada. Aman dijalankan berulang.
-- =============================================================================

begin;

revoke truncate, trigger, references, maintain on all tables in schema public from anon, authenticated;

alter default privileges for role postgres in schema public
    revoke truncate, trigger, references, maintain on tables from anon, authenticated;

commit;
