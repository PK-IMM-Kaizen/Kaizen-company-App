-- Rollback 20261228000400_revoke_excess_table_grants.sql. DRAFT.
begin;
grant truncate, trigger, references, maintain on all tables in schema public to anon, authenticated;
alter default privileges for role postgres in schema public
    grant truncate, trigger, references, maintain on tables to anon, authenticated;
commit;
