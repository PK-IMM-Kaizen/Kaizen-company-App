-- Blok verifikasi Migrasi B (dipakai run.sh). Dulu disalin dari rencana remediasi; kini disimpan di sini.
select
  (select count(*) from (select bukti_pembayaran_path from public.dad_registrations
     where bukti_pembayaran_path is not null group by 1 having count(*) > 1) d)      as dup_bukti,        -- harus 0
  (select data_type from information_schema.columns
     where table_schema = 'public' and table_name = 'site_settings' and column_name = 'value') as value_type, -- boolean
  (select public from storage.buckets where id = 'dad_photos')                        as dad_photos_public, -- true
  (select public from storage.buckets where id = 'dad_payments')                      as dad_payments_public, -- false
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'can_manage_dad')                    as can_manage_dad,   -- 0
  has_table_privilege('anon', 'public.dad_registrations', 'insert')                   as anon_insert,      -- true
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'dad_registrations')                 as dad_policies,     -- 4 policy, termasuk "public register"
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'storage' and tablename = 'objects')                          as storage_policies; -- 6 policy, termasuk "dad buckets: public upload" (5 bila …0300 sudah dijalankan)
