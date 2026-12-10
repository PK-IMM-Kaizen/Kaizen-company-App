-- LOCAL TEST ONLY. Access matrix for the RLS policies.
-- Every statement runs inside a sub-transaction that is rolled back, so tests are independent.
-- Expectations:  rows>0 | rows=0 | rows=1 | denied (SQLSTATE 42501) | blocked (rows=0 or denied)
\pset tuples_only on
\pset format unaligned

reset role;
create schema if not exists rlstest;
grant usage on schema rlstest to anon, authenticated;

create or replace function rlstest.run(q text) returns text language plpgsql as $$
declare n bigint; res text;
begin
    begin
        execute q;
        get diagnostics n = row_count;
        res := 'rows:' || n;
        raise exception using errcode = 'P0001', message = '__rollback__';
    exception when others then
        if sqlerrm = '__rollback__' then return res; end if;
        return 'err:' || sqlstate;
    end;
end $$;

create or replace function rlstest.t(label text, q text, expect text) returns text language plpgsql as $$
declare actual text := rlstest.run(q); ok boolean;
begin
    ok := case expect
        when 'rows>0'  then actual ~ '^rows:[1-9]'
        when 'rows=0'  then actual = 'rows:0'
        when 'rows=1'  then actual = 'rows:1'
        when 'denied'  then actual = 'err:42501'
        when 'blocked' then actual in ('rows:0', 'err:42501')
    end;
    return (case when ok then 'PASS' else 'FAIL' end) || ' | ' || current_user || ' | ' || label
           || ' | expected ' || expect || ', got ' || actual;
end $$;
grant execute on all functions in schema rlstest to anon, authenticated;

-- ============================ anon (public visitor) ============================
reset role; select set_config('request.jwt.claims', '{"role":"anon"}', false); set role anon;
select rlstest.t('read published news',        $q$select * from public.news where status = 'published'$q$, 'rows>0');
select rlstest.t('read draft news',            $q$select * from public.news where status = 'draft'$q$, 'rows=0');
select rlstest.t('read agendas',               $q$select * from public.agendas$q$, 'rows>0');
select rlstest.t('read pengurus',              $q$select * from public.pengurus$q$, 'rows>0');
select rlstest.t('read divisions',             $q$select * from public.divisions$q$, 'rows>0');
select rlstest.t('read alumni',                $q$select * from public.alumni$q$, 'rows>0');
select rlstest.t('read products',              $q$select * from public.products$q$, 'rows>0');
select rlstest.t('read organization_profile',  $q$select * from public.organization_profile$q$, 'rows>0');
select rlstest.t('read public site_settings',  $q$select * from public.site_settings where key in ('is_dad_open','web_settings')$q$, 'rows>0');
select rlstest.t('read other site_settings',   $q$select * from public.site_settings where key = 'internal_secret_setting'$q$, 'rows=0');
select rlstest.t('read aspirations',           $q$select * from public.aspirations$q$, 'rows=0');
select rlstest.t('read dad_registrations PII', $q$select * from public.dad_registrations$q$, 'rows=0');
select rlstest.t('read system_logs',           $q$select * from public.system_logs$q$, 'rows=0');
select rlstest.t('read profiles',              $q$select * from public.profiles$q$, 'rows=0');
select rlstest.t('submit aspiration',          $q$insert into public.aspirations (nama, kategori, pesan, status) values ('x','k','p','unread')$q$, 'rows=1');
select rlstest.t('submit aspiration as resolved', $q$insert into public.aspirations (nama, pesan, status) values ('x','p','resolved')$q$, 'denied');
select rlstest.t('submit aspiration w/ admin_note', $q$insert into public.aspirations (nama, pesan, status, admin_note) values ('x','p','unread','fake')$q$, 'denied');
select rlstest.t('register DAD',               $q$insert into public.dad_registrations (nama_lengkap, foto_url, bukti_pembayaran_path) values ('x','https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/abc.jpg','abc.jpg')$q$, 'rows=1');
select rlstest.t('register DAD pre-verified',  $q$insert into public.dad_registrations (nama_lengkap, status) values ('x','verified')$q$, 'denied');
select rlstest.t('register DAD external foto', $q$insert into public.dad_registrations (nama_lengkap, foto_url) values ('x','https://evil.example/p.jpg')$q$, 'denied');
select rlstest.t('register DAD bukti URL',     $q$insert into public.dad_registrations (nama_lengkap, bukti_pembayaran_path) values ('x','https://evil.example/p.pdf')$q$, 'denied');
select rlstest.t('update news',                $q$update public.news set title = 'hacked'$q$, 'blocked');
select rlstest.t('read agenda completion flag', $q$select is_completed from public.agendas$q$, 'rows>0');
select rlstest.t('mark agenda completed',      $q$update public.agendas set is_completed = true$q$, 'blocked');
select rlstest.t('delete dad_registrations',   $q$delete from public.dad_registrations$q$, 'blocked');
select rlstest.t('update site_settings',       $q$update public.site_settings set value = 'false' where key = 'is_dad_open'$q$, 'blocked');
select rlstest.t('forge system_logs',          $q$insert into public.system_logs (admin_name, action) values ('Super Admin','fake')$q$, 'denied');
select rlstest.t('storage: upload DAD proof',  $q$insert into storage.objects (bucket_id, name) values ('dad_payments','6f1c2b9e-0000-4000-8000-000000000000.jpg')$q$, 'rows=1');
select rlstest.t('storage: upload DAD photo',  $q$insert into storage.objects (bucket_id, name) values ('dad_photos','6f1c2b9e-0000-4000-8000-000000000001.jpg')$q$, 'rows=1');
select rlstest.t('storage: upload into folder', $q$insert into storage.objects (bucket_id, name) values ('dad_payments','x/y.jpg')$q$, 'denied');
select rlstest.t('storage: upload news image', $q$insert into storage.objects (bucket_id, name) values ('news_images','x.jpg')$q$, 'denied');
select rlstest.t('storage: list payment proofs', $q$select * from storage.objects where bucket_id = 'dad_payments'$q$, 'rows=0');
select rlstest.t('storage: overwrite proof',   $q$update storage.objects set name = 'z.jpg' where bucket_id = 'dad_payments'$q$, 'blocked');
select rlstest.t('storage: delete proof',      $q$delete from storage.objects where bucket_id = 'dad_payments'$q$, 'blocked');

-- ===================== self-registered account (role 'member') =====================
reset role; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false); set role authenticated;
select rlstest.t('stranger: read own profile',       $q$select * from public.profiles where id = auth.uid()$q$, 'rows>0');
select rlstest.t('stranger: read other profiles',    $q$select * from public.profiles where id <> auth.uid()$q$, 'rows=0');
select rlstest.t('stranger: escalate own role',      $q$update public.profiles set role = 'superadmin' where id = auth.uid()$q$, 'denied');
select rlstest.t('stranger: insert own profile',     $q$insert into public.profiles (id, role) values (auth.uid(), 'superadmin')$q$, 'denied');
select rlstest.t('stranger: read DAD PII',           $q$select * from public.dad_registrations$q$, 'rows=0');
select rlstest.t('stranger: read aspirations',       $q$select * from public.aspirations$q$, 'rows=0');
select rlstest.t('stranger: read system_logs',       $q$select * from public.system_logs$q$, 'rows=0');
select rlstest.t('stranger: read draft news',        $q$select * from public.news where status = 'draft'$q$, 'rows=0');
select rlstest.t('stranger: publish news',           $q$insert into public.news (title, status) values ('spam','published')$q$, 'denied');
select rlstest.t('stranger: edit news',              $q$update public.news set title = 'hacked'$q$, 'blocked');
select rlstest.t('stranger: delete agendas',         $q$delete from public.agendas$q$, 'blocked');
select rlstest.t('stranger: mark agenda completed',  $q$update public.agendas set is_completed = true$q$, 'blocked');
select rlstest.t('stranger: verify DAD',             $q$update public.dad_registrations set status = 'verified'$q$, 'blocked');
select rlstest.t('stranger: change web_settings',    $q$update public.site_settings set value = '{"globalMaintenance":true}' where key = 'web_settings'$q$, 'blocked');
select rlstest.t('stranger: insert setting',         $q$insert into public.site_settings (key, value) values ('evil','1')$q$, 'denied');
select rlstest.t('stranger: edit organization',      $q$update public.organization_profile set name = 'x'$q$, 'blocked');
select rlstest.t('stranger: storage upload news',    $q$insert into storage.objects (bucket_id, name) values ('news_images','x.jpg')$q$, 'denied');
select rlstest.t('stranger: storage read proofs',    $q$select * from storage.objects where bucket_id = 'dad_payments'$q$, 'rows=0');
select rlstest.t('stranger: storage delete images',  $q$delete from storage.objects where bucket_id = 'news_images'$q$, 'blocked');

-- ===================== authenticated account with NO profile row =====================
reset role; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', false); set role authenticated;
select rlstest.t('noprofile: read DAD PII',      $q$select * from public.dad_registrations$q$, 'rows=0');
select rlstest.t('noprofile: publish news',      $q$insert into public.news (title, status) values ('spam','published')$q$, 'denied');
select rlstest.t('noprofile: edit pengurus',     $q$update public.pengurus set name = 'x'$q$, 'blocked');

-- ==================== admin yang DINONAKTIFKAN (di-ban) ====================
reset role; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', false); set role authenticated;
select rlstest.t('deactivated admin: read DAD PII',   $q$select * from public.dad_registrations$q$, 'rows=0');
select rlstest.t('deactivated admin: read aspirations', $q$select * from public.aspirations$q$, 'rows=0');
select rlstest.t('deactivated admin: publish news',   $q$insert into public.news (title, status) values ('x','published')$q$, 'denied');
select rlstest.t('deactivated admin: edit agendas',   $q$update public.agendas set title = 'x'$q$, 'blocked');
select rlstest.t('deactivated admin: read proofs',    $q$select * from storage.objects where bucket_id = 'dad_payments'$q$, 'rows=0');

-- ================================= admin =================================
reset role; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', false); set role authenticated;
select rlstest.t('admin: read DAD',                $q$select * from public.dad_registrations$q$, 'rows>0');
select rlstest.t('admin: read aspirations',        $q$select * from public.aspirations$q$, 'rows>0');
select rlstest.t('admin: read draft news',         $q$select * from public.news where status = 'draft'$q$, 'rows>0');
select rlstest.t('admin: read system_logs',        $q$select * from public.system_logs$q$, 'rows>0');
select rlstest.t('admin: read all site_settings',  $q$select * from public.site_settings where key = 'internal_secret_setting'$q$, 'rows>0');
select rlstest.t('admin: create news',             $q$insert into public.news (title, status) values ('n','draft')$q$, 'rows=1');
select rlstest.t('admin: edit news',               $q$update public.news set title = 't' where slug = 'pub'$q$, 'rows=1');
select rlstest.t('admin: delete news',             $q$delete from public.news where slug = 'draft'$q$, 'rows=1');
select rlstest.t('admin: crud agendas',            $q$update public.agendas set title = 't'$q$, 'rows=1');
select rlstest.t('admin: mark agenda completed',   $q$update public.agendas set is_completed = true$q$, 'rows=1');
select rlstest.t('admin: reopen agenda',           $q$update public.agendas set is_completed = false$q$, 'rows=1');
select rlstest.t('admin: crud pengurus',           $q$delete from public.pengurus$q$, 'rows=1');
select rlstest.t('admin: crud divisions',          $q$update public.divisions set description = 'd'$q$, 'rows=1');
select rlstest.t('admin: crud alumni',             $q$insert into public.alumni (name) values ('a')$q$, 'rows=1');
select rlstest.t('admin: crud products',           $q$update public.products set price = 20$q$, 'rows=1');
select rlstest.t('admin: verify DAD',              $q$update public.dad_registrations set status = 'verified'$q$, 'rows=1');
select rlstest.t('admin: delete DAD',              $q$delete from public.dad_registrations$q$, 'rows=1');
select rlstest.t('admin: triage aspiration',       $q$update public.aspirations set status = 'resolved', admin_note = 'ok'$q$, 'rows=1');
select rlstest.t('admin: toggle DAD open',         $q$update public.site_settings set value = 'false' where key = 'is_dad_open'$q$, 'rows=1');
select rlstest.t('admin: upsert DAD open',         $q$insert into public.site_settings (key, value) values ('is_dad_open','true') on conflict (key) do update set value = excluded.value$q$, 'rows=1');
select rlstest.t('admin: change web_settings',     $q$update public.site_settings set value = '{}' where key = 'web_settings'$q$, 'blocked');
select rlstest.t('admin: upsert web_settings',     $q$insert into public.site_settings (key, value) values ('web_settings','{}') on conflict (key) do update set value = excluded.value$q$, 'denied');
select rlstest.t('admin: edit organization',       $q$update public.organization_profile set name = 'x'$q$, 'blocked');
select rlstest.t('admin: append system_logs',      $q$insert into public.system_logs (admin_name, action) values ('Admin','x')$q$, 'rows=1');
select rlstest.t('admin: delete system_logs',      $q$delete from public.system_logs$q$, 'denied');
select rlstest.t('admin: escalate own role',       $q$update public.profiles set role = 'superadmin' where id = auth.uid()$q$, 'denied');
select rlstest.t('admin: read other profiles',     $q$select * from public.profiles where id <> auth.uid()$q$, 'rows=0');
select rlstest.t('admin: storage read proofs',     $q$select * from storage.objects where bucket_id = 'dad_payments'$q$, 'rows>0');
select rlstest.t('admin: storage upload news img', $q$insert into storage.objects (bucket_id, name) values ('news_images','covers/x.jpg')$q$, 'rows=1');
select rlstest.t('admin: storage replace logo',    $q$update storage.objects set name = 'cover2.jpg' where bucket_id = 'news_images'$q$, 'rows=1');
select rlstest.t('admin: storage delete image',    $q$delete from storage.objects where bucket_id = 'news_images'$q$, 'rows=1');

-- ======================= superadmin (role stored as ' SuperAdmin ') =======================
reset role; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', false); set role authenticated;
select rlstest.t('super: read DAD',               $q$select * from public.dad_registrations$q$, 'rows>0');
select rlstest.t('super: save web_settings',      $q$insert into public.site_settings (key, value) values ('web_settings','{}'), ('is_dad_open','true') on conflict (key) do update set value = excluded.value$q$, 'rows>0');
select rlstest.t('super: edit organization',      $q$insert into public.organization_profile (id, name) values (1,'New') on conflict (id) do update set name = excluded.name$q$, 'rows=1');
select rlstest.t('super: escalate others',        $q$update public.profiles set role = 'superadmin'$q$, 'denied');

-- ============================ structural checks ============================
reset role;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' | postgres | no unconditional write policy remains on app tables | found ' || count(*)
from pg_policies where schemaname = 'public' and cmd in ('INSERT','UPDATE','DELETE','ALL')
  and (coalesce(qual,'') = 'true' or coalesce(with_check,'') = 'true');
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' | postgres | global storage policy dropped | found ' || count(*)
from pg_policies where schemaname = 'storage' and policyname = 'global anon all';
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' | postgres | unrelated bucket policy preserved | found ' || count(*)
from pg_policies where schemaname = 'storage' and policyname = 'unrelated bucket owner read';
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' | postgres | agendas.is_completed boolean not null default false | found ' || count(*)
from information_schema.columns where table_schema = 'public' and table_name = 'agendas' and column_name = 'is_completed'
  and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false';
select case when not public then 'PASS' else 'FAIL' end || ' | postgres | dad_payments bucket is private | public=' || public
from storage.buckets where id = 'dad_payments';
select case when bool_and(p.proconfig @> array['search_path=""']) then 'PASS' else 'FAIL' end
       || ' | postgres | SECURITY DEFINER helpers pin search_path | ' || string_agg(p.proname || '=' || coalesce(array_to_string(p.proconfig, ','), 'none'), '; ')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private';
