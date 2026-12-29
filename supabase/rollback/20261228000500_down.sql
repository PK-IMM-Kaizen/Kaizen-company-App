-- Rollback 20261228000500_site_settings_jsonb.sql. DRAFT.
-- Baris non-boolean (web_settings: maintenance, pengumuman, akses admin) tidak bisa dikonversi ke
-- boolean. Baris itu disalin dulu ke private.site_settings_rollback_backup, baru dihapus dari tabel.
-- Tidak ada data yang hilang. Bila nanti 0500 dijalankan lagi, pulihkan dengan:
--   insert into public.site_settings (key, value) select key, value from private.site_settings_rollback_backup
--   on conflict (key) do update set value = excluded.value;
begin;
create table if not exists private.site_settings_rollback_backup (key text, value jsonb, saved_at timestamptz default now());
revoke all on private.site_settings_rollback_backup from public, anon, authenticated;
insert into private.site_settings_rollback_backup (key, value)
    select key, value from public.site_settings where jsonb_typeof(value) <> 'boolean';
delete from public.site_settings where jsonb_typeof(value) <> 'boolean';
alter table public.site_settings alter column value type boolean using (value #>> '{}')::boolean;
commit;
