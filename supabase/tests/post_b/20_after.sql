-- Sesudah 0200, 0300, 0400, 0500 (masing-masing dijalankan dua kali).
\set S '00000000-0000-0000-0000-0000000000a1'
\set A '00000000-0000-0000-0000-0000000000a2'
\set B1 '00000000-0000-0000-0000-0000000000b1'
\set B2 '00000000-0000-0000-0000-0000000000b2'

-- 0200: handle_new_user
select t.chk('0200: search_path dikunci', (select array_to_string(proconfig, ',') from pg_proc where oid = 'public.handle_new_user()'::regprocedure), 'search_path=""');
select t.chk('0200: tidak lagi mengisi role', (select (prosrc ~* 'role')::text from pg_proc where oid = 'public.handle_new_user()'::regprocedure), 'false');
select t.chk('0200: tetap SECURITY DEFINER', (select prosecdef::text from pg_proc where oid = 'public.handle_new_user()'::regprocedure), 'true');
select t.chk('0200: anon tidak boleh EXECUTE', has_function_privilege('anon', 'public.handle_new_user()', 'execute')::text, 'false');
select t.chk('0200: authenticated tidak boleh EXECUTE', has_function_privilege('authenticated', 'public.handle_new_user()', 'execute')::text, 'false');
select t.chk('0200: RPC handle_new_user oleh anon ditolak', t.as_role('anon', null, 'select public.handle_new_user()::text'), 'ERR:42501');
select t.chk('0200: trigger auth tetap membuat profil (sign-up)', (select count(*)::text from public.profiles where id = :'B1'), '1');
select t.chk('0200: profil sign-up tanpa role', (select coalesce(role, '<null>') from public.profiles where id = :'B1'), '<null>');
select t.chk('0200: kolom superadmin terisi default', (select superadmin from public.profiles where id = :'B1'), 'admin');
select t.chk('0200: akun sign-up tidak punya akses dashboard', t.as_role('authenticated', :'B1', 'select private.is_admin()::text'), 'false');
select t.chk('0200: /api/users (service_role) set role admin', t.as_role('service_role', null,
    'insert into public.profiles (id, email, role) values (''' || :'B2' || ''', ''b2@test.local'', ''admin'') on conflict (id) do update set role = excluded.role returning role'), 'admin');
select t.chk('0200: /api/users (service_role) set role superadmin', t.as_role('service_role', null,
    'insert into public.profiles (id, email, role) values (''' || :'B2' || ''', ''b2@test.local'', ''superadmin'') on conflict (id) do update set role = excluded.role returning role'), 'superadmin');
select t.chk('0200: user biasa tidak bisa menaikkan role sendiri', t.as_role('authenticated', :'B1',
    'update public.profiles set role = ''superadmin'' where id = ''' || :'B1' || ''' returning 1'), 'ERR:42501');

-- 0300: policy template
select t.chk('0300: policy template hilang', (select count(*)::text from pg_policies where policyname = 'Allow public upload payment proof'), '0');
select t.chk('0300: admin tetap upload news_images', t.as_role('authenticated', :'A', 'insert into storage.objects (bucket_id, name) values (''news_images'', ''n.jpg'') returning 1'), '1');
select t.chk('0300: admin tetap upload pengurus_photos', t.as_role('authenticated', :'A', 'insert into storage.objects (bucket_id, name) values (''pengurus_photos'', ''p.jpg'') returning 1'), '1');
select t.chk('0300: anon upload dad_photos tetap ditolak', t.as_role('anon', null, 'insert into storage.objects (bucket_id, name) values (''dad_photos'', ''x.jpg'') returning 1'), 'ERR:42501');
select t.chk('0300: anon upload nama_bucket_kamu ditolak', t.as_role('anon', null, 'insert into storage.objects (bucket_id, name) values (''nama_bucket_kamu'', ''x.jpg'') returning 1'), 'ERR:42501');
select t.chk('0300: admin baca file dad tetap', t.as_role('authenticated', :'A', 'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '4');

-- 0400: grant
select t.chk('0400: anon/authenticated tanpa TRUNCATE/TRIGGER/REFERENCES/MAINTAIN', (select count(*)::text
    from pg_class c, aclexplode(c.relacl) a
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
      and a.privilege_type in ('TRUNCATE','TRIGGER','REFERENCES','MAINTAIN')), '0');
select t.chk('0400: grant SELECT/INSERT/UPDATE/DELETE tidak berubah', (select count(*)::text from pg_class c, aclexplode(c.relacl) a
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.privilege_type in ('SELECT','INSERT','UPDATE','DELETE')),
    (select v from t.kv where k = 'crud_grants'));
select t.chk('0400: service_role tetap TRUNCATE', has_table_privilege('service_role', 'public.dad_registrations', 'truncate')::text, 'true');
select t.chk('0400: anon TRUNCATE ditolak', t.as_role('anon', null, 'truncate public.dad_registrations'), 'ERR:42501');
select t.chk('0400: anon baca site_settings', t.as_role('anon', null, 'select value::text from public.site_settings where key = ''is_dad_open'''), 'false');
-- Seperti aplikasi: insert tanpa RETURNING (anon tidak punya policy SELECT di aspirations).
\set ON_ERROR_STOP 0
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
insert into public.aspirations (nama, kategori, pesan, status) values ('x', 'y', 'z', 'unread');
reset role;
\set ON_ERROR_STOP 1
select t.chk('0400: anon kirim aspirasi', (select count(*)::text from public.aspirations), '1');
delete from public.aspirations;
select t.chk('0400: admin ubah status pendaftar', t.as_role('authenticated', :'A', 'with u as (update public.dad_registrations set status = ''verified'' returning 1) select count(*)::text from u'), '2');
select t.chk('0400: admin hapus pendaftar', t.as_role('authenticated', :'A', 'with u as (delete from public.dad_registrations returning 1) select count(*)::text from u'), '2');
select t.chk('0400: service_role insert pendaftar (API register)', t.as_role('service_role', null,
    'insert into public.dad_registrations (nama_lengkap, asal, tempat_tanggal_lahir, alamat_sekarang, prodi) values (''a'',''b'',''c'',''d'',''e'') returning 1'), '1');
create table public.zz_new_table (id int);
select t.chk('0400: tabel baru tanpa TRUNCATE untuk anon', has_table_privilege('anon', 'public.zz_new_table', 'truncate')::text, 'false');
select t.chk('0400: tabel baru tetap SELECT untuk anon', has_table_privilege('anon', 'public.zz_new_table', 'select')::text, 'true');
drop table public.zz_new_table;

-- 0500: site_settings jsonb
select t.chk('0500: tipe kolom jsonb', (select data_type from information_schema.columns where table_name = 'site_settings' and column_name = 'value'), 'jsonb');
select t.chk('0500: is_dad_open tetap false (jsonb boolean)', (select jsonb_typeof(value) || ':' || value::text from public.site_settings where key = 'is_dad_open'), 'boolean:false');
select t.chk('0500: superadmin simpan Pengaturan Web (2 baris, 1 upsert)', t.as_role('authenticated', :'S',
    'with u as (insert into public.site_settings (key, value) values (''web_settings'', ''{"pages":{},"adminPages":{}}''), (''is_dad_open'', ''false'') on conflict (key) do update set value = excluded.value returning 1) select count(*)::text from u'), '2');
select t.chk('0500: admin tidak bisa membuat web_settings', t.as_role('authenticated', :'A',
    'insert into public.site_settings (key, value) values (''web_settings'', ''{}'') returning 1'), 'ERR:42501');
select t.chk('0500: admin tetap toggle is_dad_open', t.as_role('authenticated', :'A',
    'with u as (insert into public.site_settings (key, value) values (''is_dad_open'', ''true'') on conflict (key) do update set value = excluded.value returning 1) select count(*)::text from u'), '1');
select t.chk('0500: anon tidak bisa toggle', t.as_role('anon', null,
    'with u as (update public.site_settings set value = ''true'' where key = ''is_dad_open'' returning 1) select count(*)::text from u'), '0');
