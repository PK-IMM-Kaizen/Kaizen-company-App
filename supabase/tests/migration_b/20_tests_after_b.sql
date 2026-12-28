-- Uji setelah Migrasi B diterapkan. Berlaku untuk kedua varian tipe site_settings.value.
\set S '00000000-0000-0000-0000-0000000000a1'
\set A '00000000-0000-0000-0000-0000000000a2'
\set N '00000000-0000-0000-0000-0000000000a3'
\set X '00000000-0000-0000-0000-0000000000a4'

-- Struktur dan grant
select t.chk('struktur: dad_photos private', (select public::text from storage.buckets where id = 'dad_photos'), 'false');
select t.chk('struktur: dad_payments tetap private', (select public::text from storage.buckets where id = 'dad_payments'), 'false');
select t.chk('struktur: bucket konten tetap publik',
    (select string_agg(id || '=' || public, ',' order by id) from storage.buckets where id not like 'dad_%'),
    'ekowir_images=true,news_images=true,organization-assets=true,pengurus_photos=true');
select t.chk('struktur: batas ukuran/MIME bucket DAD tidak berubah',
    (select string_agg(id || ':' || file_size_limit || ':' || array_length(allowed_mime_types, 1), ',' order by id) from storage.buckets where id like 'dad_%'),
    'dad_payments:5242880:7,dad_photos:10485760:6');
select t.chk('struktur: can_manage_dad ada', (select count(*)::text from pg_proc where proname = 'can_manage_dad'), '1');
select t.chk('struktur: unique index bukti ada', (select count(*)::text from pg_indexes where indexname = 'dad_registrations_bukti_path_key'), '1');
select t.chk('grant: anon insert dad_registrations', has_table_privilege('anon', 'public.dad_registrations', 'insert')::text, 'false');
select t.chk('grant: authenticated insert dad_registrations', has_table_privilege('authenticated', 'public.dad_registrations', 'insert')::text, 'false');
select t.chk('grant: service_role insert dad_registrations', has_table_privilege('service_role', 'public.dad_registrations', 'insert')::text, 'true');
select t.chk('grant: anon select/update/delete dad tetap (diatur RLS)',
    (has_table_privilege('anon', 'public.dad_registrations', 'select') and has_table_privilege('anon', 'public.dad_registrations', 'update')
     and has_table_privilege('anon', 'public.dad_registrations', 'delete'))::text, 'true');
select t.chk('policy: dad_registrations',
    (select string_agg(policyname, ' | ' order by policyname) from pg_policies where tablename = 'dad_registrations'),
    'dad_registrations: admin delete | dad_registrations: admin read | dad_registrations: admin update');
select t.chk('policy: storage.objects',
    (select string_agg(policyname, ' | ' order by policyname) from pg_policies where schemaname = 'storage'),
    'Allow public upload payment proof | app buckets: admin delete | app buckets: admin read | app buckets: admin update | app buckets: admin upload | dad buckets: admin delete | dad buckets: admin read');
select t.chk('policy: site_settings public read & superadmin delete tidak disentuh',
    (select string_agg(policyname, ' | ' order by policyname) from pg_policies where tablename = 'site_settings' and policyname not in ('site_settings: insert', 'site_settings: update')),
    'site_settings: public read | site_settings: superadmin delete');
select t.chk('fungsi: exec can_manage_dad tidak untuk PUBLIC',
    (select bool_or(a.grantee = 0)::text from pg_proc p, aclexplode(p.proacl) a where p.proname = 'can_manage_dad'), 'false');

-- can_manage_dad per role (pengaturan default: web_settings tidak ada)
select t.chk('can_manage_dad: anon', t.as_role('anon', null, 'select private.can_manage_dad()::text'), 'false');
select t.chk('can_manage_dad: akun tanpa role', t.as_role('authenticated', :'N', 'select private.can_manage_dad()::text'), 'false');
select t.chk('can_manage_dad: uid tidak dikenal', t.as_role('authenticated', '00000000-0000-0000-0000-00000000dead', 'select private.can_manage_dad()::text'), 'false');
select t.chk('can_manage_dad: admin dibanned', t.as_role('authenticated', :'X', 'select private.can_manage_dad()::text'), 'false');
select t.chk('can_manage_dad: admin', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');
select t.chk('can_manage_dad: superadmin', t.as_role('authenticated', :'S', 'select private.can_manage_dad()::text'), 'true');

-- dad_registrations
\set INS 'insert into public.dad_registrations (nama_lengkap, asal, tempat_tanggal_lahir, alamat_sekarang, prodi) values (''x'',''x'',''x'',''x'',''x'') returning 1'
select t.chk('dad: anon insert', t.as_role('anon', null, :'INS'), 'ERR:42501');
select t.chk('dad: akun tanpa role insert', t.as_role('authenticated', :'N', :'INS'), 'ERR:42501');
select t.chk('dad: admin insert langsung', t.as_role('authenticated', :'A', :'INS'), 'ERR:42501');
select t.chk('dad: service_role insert (jalur /api/dad/register)', t.as_role('service_role', null, :'INS'), '1');
select t.chk('dad: anon select', t.as_role('anon', null, 'select count(*)::text from public.dad_registrations'), '0');
select t.chk('dad: akun tanpa role select', t.as_role('authenticated', :'N', 'select count(*)::text from public.dad_registrations'), '0');
select t.chk('dad: admin dibanned select', t.as_role('authenticated', :'X', 'select count(*)::text from public.dad_registrations'), '0');
select t.chk('dad: admin select', t.as_role('authenticated', :'A', 'select count(*)::text from public.dad_registrations'), '2');
select t.chk('dad: superadmin select', t.as_role('authenticated', :'S', 'select count(*)::text from public.dad_registrations'), '2');
select t.chk('dad: anon update', t.as_role('anon', null, 'with u as (update public.dad_registrations set status = ''verified'' returning 1) select count(*)::text from u'), '0');
select t.chk('dad: akun tanpa role delete', t.as_role('authenticated', :'N', 'with d as (delete from public.dad_registrations returning 1) select count(*)::text from d'), '0');
select t.chk('dad: admin update status', t.as_role('authenticated', :'A', 'with u as (update public.dad_registrations set status = ''verified'' returning 1) select count(*)::text from u'), '2');
select t.chk('dad: admin delete', t.as_role('authenticated', :'A', 'with d as (delete from public.dad_registrations returning 1) select count(*)::text from d'), '2');
select t.chk('dad: unique bukti menolak duplikat', t.as_role('service_role', null,
    'insert into public.dad_registrations (nama_lengkap, asal, tempat_tanggal_lahir, alamat_sekarang, prodi, bukti_pembayaran_path) values (''x'',''x'',''x'',''x'',''x'',''1700000000000-uji-satu.pdf'') returning 1'), 'ERR:23505');

-- site_settings (DAD ditutup/dibuka)
\set UPD_DAD 'with u as (update public.site_settings set value = (not (value::text)::boolean)::text::%s where key = ''is_dad_open'' returning 1) select count(*)::text from u'
select t.chk('settings: anon baca is_dad_open', t.as_role('anon', null, 'select value::text from public.site_settings where key = ''is_dad_open'''), 'false');
select t.chk('settings: anon buka DAD', t.as_role('anon', null, format(:'UPD_DAD', pg_typeof((select value from public.site_settings where key = 'is_dad_open')))), '0');
select t.chk('settings: akun tanpa role buka DAD', t.as_role('authenticated', :'N', format(:'UPD_DAD', pg_typeof((select value from public.site_settings where key = 'is_dad_open')))), '0');
select t.chk('settings: admin buka/tutup DAD', t.as_role('authenticated', :'A', format(:'UPD_DAD', pg_typeof((select value from public.site_settings where key = 'is_dad_open')))), '1');
select t.chk('settings: superadmin buka/tutup DAD', t.as_role('authenticated', :'S', format(:'UPD_DAD', pg_typeof((select value from public.site_settings where key = 'is_dad_open')))), '1');
select t.chk('settings: admin buat key lain', t.as_role('authenticated', :'A',
    format('insert into public.site_settings (key, value) values (''maintenance'', ''false''::%s) returning 1', pg_typeof((select value from public.site_settings where key = 'is_dad_open')))), 'ERR:42501');
select t.chk('settings: superadmin buat key lain', t.as_role('authenticated', :'S',
    format('insert into public.site_settings (key, value) values (''maintenance'', ''false''::%s) returning 1', pg_typeof((select value from public.site_settings where key = 'is_dad_open')))), '1');

-- Storage
\set UP 'insert into storage.objects (bucket_id, name) values (''%s'', ''%s'') returning 1'
select t.chk('storage: anon upload dad_photos', t.as_role('anon', null, format(:'UP', 'dad_photos', 'a.jpg')), 'ERR:42501');
select t.chk('storage: anon upload dad_payments', t.as_role('anon', null, format(:'UP', 'dad_payments', 'a.pdf')), 'ERR:42501');
select t.chk('storage: anon upload bucket template', t.as_role('anon', null, format(:'UP', 'nama_bucket_kamu', 'a.pdf')), 'ERR:23503');
select t.chk('storage: akun tanpa role upload dad_photos', t.as_role('authenticated', :'N', format(:'UP', 'dad_photos', 'a.jpg')), 'ERR:42501');
select t.chk('storage: admin upload dad_photos (sengaja dicabut)', t.as_role('authenticated', :'A', format(:'UP', 'dad_photos', 'a.jpg')), 'ERR:42501');
select t.chk('storage: admin upload news_images', t.as_role('authenticated', :'A', format(:'UP', 'news_images', 'n.jpg')), '1');
select t.chk('storage: admin upload pengurus_photos', t.as_role('authenticated', :'A', format(:'UP', 'pengurus_photos', 'p.jpg')), '1');
select t.chk('storage: akun tanpa role upload news_images', t.as_role('authenticated', :'N', format(:'UP', 'news_images', 'n.jpg')), 'ERR:42501');
select t.chk('storage: anon list dad', t.as_role('anon', null, 'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '0');
select t.chk('storage: akun tanpa role list dad', t.as_role('authenticated', :'N', 'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '0');
select t.chk('storage: admin baca dad (signed URL)', t.as_role('authenticated', :'A', 'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '4');
select t.chk('storage: superadmin baca dad', t.as_role('authenticated', :'S', 'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '4');
select t.chk('storage: admin update objek dad (sengaja dicabut)', t.as_role('authenticated', :'A',
    'with u as (update storage.objects set name = name || ''x'' where bucket_id like ''dad_%'' returning 1) select count(*)::text from u'), '0');
select t.chk('storage: anon delete dad', t.as_role('anon', null, 'with d as (delete from storage.objects where bucket_id like ''dad_%'' returning 1) select count(*)::text from d'), '0');
select t.chk('storage: admin delete dad (hapus pendaftar)', t.as_role('authenticated', :'A',
    'with d as (delete from storage.objects where bucket_id like ''dad_%'' returning 1) select count(*)::text from d'), '4');
select t.chk('storage: admin baca bucket konten', t.as_role('authenticated', :'A', 'select count(*)::text from storage.objects where bucket_id in (''news_images'', ''pengurus_photos'')'), '2');
select t.chk('storage: service_role upload dad (signed upload URL)', t.as_role('service_role', null, format(:'UP', 'dad_photos', 'b.jpg')), '1');

-- Data tidak berubah oleh migrasi
select t.chk('data: baris pendaftar utuh', (select count(*)::text from public.dad_registrations), '2');
select t.chk('data: objek storage utuh', (select count(*)::text from storage.objects), '6');
select t.chk('data: foto_url lama tidak diubah', (select count(*)::text from public.dad_registrations where foto_url like 'https://%/object/public/dad_photos/%'), '2');
