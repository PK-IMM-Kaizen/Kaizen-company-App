-- Blok verifikasi Migrasi B (dipakai run.sh). Dulu disalin dari rencana remediasi; kini disimpan di sini.
select
  (select public from storage.buckets where id = 'dad_photos')                        as dad_photos_public, -- false
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'can_manage_dad')                    as can_manage_dad,   -- 1
  (select count(*) from pg_indexes where indexname = 'dad_registrations_bukti_path_key') as bukti_index,   -- 1
  has_table_privilege('anon', 'public.dad_registrations', 'insert')                   as anon_insert,      -- false
  has_table_privilege('authenticated', 'public.dad_registrations', 'insert')          as auth_insert,      -- false
  has_table_privilege('service_role', 'public.dad_registrations', 'insert')           as service_insert,   -- true
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'dad_registrations')                 as dad_policies,     -- admin read | admin update | admin delete
  (select count(*) from pg_policies where schemaname = 'storage'
     and policyname = 'dad buckets: public upload')                                   as public_upload,    -- 0
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'site_settings'
     and policyname in ('site_settings: insert', 'site_settings: update')
     and coalesce(with_check, '') like '%can_manage_dad%')                            as settings_policies; -- 2
