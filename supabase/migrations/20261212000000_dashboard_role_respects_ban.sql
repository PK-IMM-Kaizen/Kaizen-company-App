-- =============================================================================
-- Akun yang dinonaktifkan (ban di Supabase Auth lewat PATCH /api/users/status) langsung
-- kehilangan hak admin di RLS, walaupun access token lamanya belum kedaluwarsa (±1 jam).
-- Bergantung pada 20261210000000_security_hardening.sql (fungsi private.dashboard_role).
-- Aman dijalankan berulang.
-- =============================================================================

begin;

create or replace function private.dashboard_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select lower(trim(p.role::text))
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (select auth.uid())
      and (u.banned_until is null or u.banned_until <= now())
$$;

revoke all on function private.dashboard_role() from public;
grant execute on function private.dashboard_role() to anon, authenticated;

commit;
