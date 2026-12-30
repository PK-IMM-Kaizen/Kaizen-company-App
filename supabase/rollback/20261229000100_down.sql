-- Rollback 20261229000100_db_hardening: kembali ke keadaan produksi 29 Des 2026.
drop trigger if exists system_logs_set_actor on public.system_logs;
drop function if exists private.system_logs_set_actor();
alter default privileges for role postgres grant execute on functions to public;
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated;
alter default privileges for role postgres in schema storage grant execute on functions to anon, authenticated;
update storage.buckets
set file_size_limit = null, allowed_mime_types = null
where id in ('ekowir_images', 'news_images', 'organization-assets', 'pengurus_photos');
