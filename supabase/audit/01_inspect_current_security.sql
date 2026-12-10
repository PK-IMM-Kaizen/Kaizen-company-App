-- READ-ONLY inspection of the live security configuration.
-- Run in Supabase Dashboard -> SQL Editor and save every result set BEFORE applying
-- supabase/migrations/20261210000000_security_hardening.sql. Nothing here modifies data.

-- 1. Every table in exposed schemas, with its RLS status (rls_enabled = false is a finding).
select n.nspname as schema, c.relname as table, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and n.nspname in ('public', 'storage')
order by 1, 2;

-- 2. All current policies (this is what the migration replaces - keep a copy to roll back).
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, cmd, policyname;

-- 3. Policies that only check "is logged in". With public sign-up enabled, these grant
--    access to ANY self-registered account.
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
  and (coalesce(qual, '') ~* '^\(?true\)?$'
       or coalesce(with_check, '') ~* '^\(?true\)?$'
       or coalesce(qual, '') || coalesce(with_check, '') ~* 'auth\.role\(\)|auth\.uid\(\) is not null'
       or 'authenticated' = any (roles) and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL'));

-- 4. Views (they run with the owner's rights unless security_invoker is set).
select schemaname, viewname, definition from pg_views where schemaname = 'public';
select c.relname, c.reloptions from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'v';

-- 5. Functions in public: SECURITY DEFINER without a fixed search_path are a finding.
select p.proname, p.prosecdef as security_definer, p.proconfig as config,
       pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.prosecdef desc, p.proname;

-- 6. Triggers on auth.users (e.g. handle_new_user) and the profile defaults they set.
--    CRITICAL to check: what role does a self-registered account receive?
select tgname, pg_get_triggerdef(t.oid)
from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal;

select column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

-- 7. How many accounts hold each role, and accounts with no profile row.
select coalesce(lower(trim(role::text)), '<null>') as role, count(*) from public.profiles group by 1;
select count(*) as auth_users_without_profile
from auth.users u left join public.profiles p on p.id = u.id where p.id is null;

-- 8. Accounts that signed themselves up (not created by /api/users) - review these.
--    /api/users creates users with email_confirm = true, so they have no confirmation_sent_at.
select u.id, u.email, u.created_at, u.confirmation_sent_at, u.last_sign_in_at, p.role
from auth.users u left join public.profiles p on p.id = u.id
where u.confirmation_sent_at is not null
order by u.created_at desc;

-- 9. Storage buckets: public flag and limits.
select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id;

-- 10. Columns of the tables whose policies check specific columns.
select table_name, column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('aspirations', 'dad_registrations', 'news', 'site_settings')
order by table_name, ordinal_position;
