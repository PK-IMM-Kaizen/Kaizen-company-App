-- Blok verifikasi Migrasi B (dipakai run.sh). Dulu disalin dari rencana remediasi; kini disimpan di sini.
-- anon: harus false dan 0
begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select private.can_manage_dad() as anon_can, (select count(*) from public.dad_registrations) as anon_rows;
rollback;

-- admin sah: harus true dan jumlah baris = jumlah pendaftar
begin;
select set_config('request.jwt.claims',
  json_build_object('role', 'authenticated',
                    'sub', (select p.id from public.profiles p join auth.users u on u.id = p.id
                           where lower(p.role) = 'admin' and (u.banned_until is null or u.banned_until <= now())
                           order by p.id limit 1))::text, true);
set local role authenticated;
select private.can_manage_dad() as admin_can, (select count(*) from public.dad_registrations) as admin_rows;
rollback;

-- akun tanpa role (mis. hasil sign-up): harus false dan 0
begin;
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}', true);
set local role authenticated;
select private.can_manage_dad() as norole_can, (select count(*) from public.dad_registrations) as norole_rows;
rollback;
