-- Snapshot keadaan yang disentuh 0200-0500, untuk membandingkan sebelum migrasi dan sesudah rollback.
\pset format unaligned
\pset tuples_only on
\i /mb/90_snapshot.sql
select 'fn', p.oid::regprocedure::text, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), ''), md5(p.prosrc),
    has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute')
from pg_proc p where p.oid = 'public.handle_new_user()'::regprocedure;
select 'trigger', tgname, tgenabled from pg_trigger where tgname = 'on_auth_user_created';
select 'column', data_type from information_schema.columns where table_name = 'site_settings' and column_name = 'value';
select 'row', key, value::text from public.site_settings order by key;
select 'defacl', d.defaclrole::regrole::text, a.grantee::regrole::text, a.privilege_type
from pg_default_acl d, aclexplode(d.defaclacl) a order by 2, 3, 4;
