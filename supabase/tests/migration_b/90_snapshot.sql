-- Snapshot keadaan yang disentuh Migrasi B, untuk dibandingkan antar database.
\pset format unaligned
\pset tuples_only on
select 'policy', schemaname, tablename, policyname, cmd, roles::text, coalesce(qual, ''), coalesce(with_check, '')
from pg_policies order by 2, 3, 4;
select 'bucket', id, public from storage.buckets order by 2;
select 'grant', c.relname, a.grantee::regrole::text, a.privilege_type
from pg_class c, aclexplode(c.relacl) a
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 2, 3, 4;
select 'index', indexname from pg_indexes where schemaname = 'public' order by 2;
