-- Rollback 20261228000500_site_settings_jsonb.sql. DESTRUKTIF: baris non-boolean (web_settings,
-- berisi maintenance dan akses admin) dihapus, karena tidak bisa dikonversi ke boolean.
-- Catat isi web_settings lebih dulu bila ingin disimpan: select value from public.site_settings where key = 'web_settings';
begin;
delete from public.site_settings where jsonb_typeof(value) <> 'boolean';
alter table public.site_settings alter column value type boolean using (value #>> '{}')::boolean;
commit;
