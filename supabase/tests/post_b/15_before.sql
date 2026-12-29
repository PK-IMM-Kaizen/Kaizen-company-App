-- Keadaan produksi sebelum 0200-0500 (sesudah B): membuktikan temuannya nyata di fixture.
\set S '00000000-0000-0000-0000-0000000000a1'
select t.chk('pra: anon boleh EXECUTE handle_new_user (S1/S6)', has_function_privilege('anon', 'public.handle_new_user()', 'execute')::text, 'true');
select t.chk('pra: handle_new_user tanpa search_path', (select coalesce(array_to_string(proconfig, ','), '<none>') from pg_proc where oid = 'public.handle_new_user()'::regprocedure), '<none>');
select t.chk('pra: sign-up sendiri tetap role null berkat guard', (select coalesce(role, '<null>') from public.profiles where id = '00000000-0000-0000-0000-0000000000b0'), '<null>');
select t.chk('pra: policy template ada (S7)', (select count(*)::text from pg_policies where policyname = 'Allow public upload payment proof'), '1');
select t.chk('pra: anon punya TRUNCATE (S9)', has_table_privilege('anon', 'public.dad_registrations', 'truncate')::text, 'true');
select t.chk('pra: superadmin simpan web_settings ditolak (S4)', t.as_role('authenticated', :'S',
    'insert into public.site_settings (key, value) values (''web_settings'', ''{"adminPages":{}}'') on conflict (key) do update set value = excluded.value returning 1'), 'ERR:22P02');
create table t.kv (k text primary key, v text);
insert into t.kv select 'crud_grants', count(*)::text from pg_class c, aclexplode(c.relacl) a
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.privilege_type in ('SELECT','INSERT','UPDATE','DELETE');
