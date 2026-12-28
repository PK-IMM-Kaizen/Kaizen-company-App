-- Hanya untuk varian site_settings.value = jsonb: adminPages benar-benar dibaca.
\set A '00000000-0000-0000-0000-0000000000a2'
\set S '00000000-0000-0000-0000-0000000000a1'

insert into public.site_settings (key, value) values ('web_settings', '{"adminPages": {"/dashboard/daftar-dad": false}}');
select t.chk('jsonb: DAD dimatikan -> admin can_manage_dad', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'false');
select t.chk('jsonb: DAD dimatikan -> admin select', t.as_role('authenticated', :'A', 'select count(*)::text from public.dad_registrations'), '0');
select t.chk('jsonb: DAD dimatikan -> admin baca file dad', t.as_role('authenticated', :'A', 'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '0');
select t.chk('jsonb: DAD dimatikan -> admin toggle is_dad_open',
    t.as_role('authenticated', :'A', 'with u as (update public.site_settings set value = ''true'' where key = ''is_dad_open'' returning 1) select count(*)::text from u'), '0');
select t.chk('jsonb: DAD dimatikan -> admin tetap kelola bucket konten',
    t.as_role('authenticated', :'A', 'insert into storage.objects (bucket_id, name) values (''news_images'', ''z.jpg'') returning 1'), '1');
select t.chk('jsonb: DAD dimatikan -> superadmin tetap', t.as_role('authenticated', :'S', 'select private.can_manage_dad()::text'), 'true');
select t.chk('jsonb: admin tidak bisa ubah web_settings',
    t.as_role('authenticated', :'A', 'with u as (update public.site_settings set value = ''{}'' where key = ''web_settings'' returning 1) select count(*)::text from u'), '0');

update public.site_settings set value = '{"adminPages": {"/dashboard/daftar-dad": true}}' where key = 'web_settings';
select t.chk('jsonb: DAD diizinkan -> admin', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');

update public.site_settings set value = '{"adminPages": {}}' where key = 'web_settings';
select t.chk('jsonb: kunci DAD tidak ada -> admin (default)', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');

update public.site_settings set value = '{"pages": {}}' where key = 'web_settings';
select t.chk('jsonb: adminPages tidak ada -> admin (default)', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');

update public.site_settings set value = '"false"' where key = 'web_settings';
select t.chk('jsonb: web_settings string -> admin (default, sama dgn mergeWebSettings)', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');

update public.site_settings set value = 'false' where key = 'web_settings';
select t.chk('jsonb: web_settings boolean -> admin (default)', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');

update public.site_settings set value = '{"adminPages": {"/dashboard/daftar-dad": "false"}}' where key = 'web_settings';
select t.chk('jsonb: nilai string "false" -> admin diblok (->> menghasilkan teks false)', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'false');
