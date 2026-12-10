-- =============================================================================
-- Security hardening: Row Level Security + Storage policies
-- =============================================================================
-- DO NOT run this on production before you have:
--   1. Run supabase/audit/01_inspect_current_security.sql and saved its output
--      (it records the policies this migration REPLACES, so you can restore them).
--   2. Applied it to a staging/branch project and clicked through every dashboard page.
--   3. Deployed the matching application code (this branch) first.
--
-- What it does:
--   * Adds private.is_admin() / private.is_superadmin(), based on public.profiles.role.
--   * DROPS every existing policy on the 11 application tables and recreates a
--     least-privilege set derived from how the app actually uses each table.
--   * Drops storage.objects policies that target the app's buckets (or no bucket at
--     all) and recreates them; policies scoped only to other buckets are untouched.
--   * Makes the dad_payments bucket private and sets size / MIME limits on the
--     two buckets that accept anonymous uploads.
--
-- Why: public sign-up is enabled on this project, so "authenticated" means
-- "anyone with an email address". Policies must check the dashboard role,
-- never just auth.role() = 'authenticated'.
--
-- The whole file runs in one transaction: if any statement fails, nothing changes.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0a. dad_registrations.status: dipakai dashboard Pendaftar DAD (verifikasi) dan policy di bawah,
--     tetapi belum ada di database produksi (yang ada hanya status_pembayaran, tidak dipakai kode).
--     Data lama menjadi 'pending', sama seperti yang selama ini ditampilkan dashboard.
--     status_pembayaran tidak diubah.
-- -----------------------------------------------------------------------------
alter table public.dad_registrations
    add column if not exists status text not null default 'pending';

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'dad_registrations_status_check'
          and conrelid = 'public.dad_registrations'::regclass
    ) then
        alter table public.dad_registrations
            add constraint dad_registrations_status_check
            check (status in ('pending', 'verified', 'rejected'));
    end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 0. Preflight: stop with a clear message if a table/column the policies rely on is missing.
--    (Columns were inferred from the app code, not from the live schema.)
-- -----------------------------------------------------------------------------
do $$
declare
    missing text;
begin
    select string_agg(format('%s.%s', r.tbl, r.col), ', ' order by r.tbl, r.col)
    into missing
    from (values
        ('profiles', 'id'), ('profiles', 'role'),
        ('news', 'status'),
        ('aspirations', 'status'), ('aspirations', 'admin_note'),
        ('dad_registrations', 'status'), ('dad_registrations', 'foto_url'),
        ('dad_registrations', 'bukti_pembayaran_path'),
        ('site_settings', 'key'),
        ('agendas', 'id'), ('pengurus', 'id'), ('divisions', 'id'), ('alumni', 'id'),
        ('products', 'id'), ('organization_profile', 'id'), ('system_logs', 'id')
    ) as r(tbl, col)
    where not exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = r.tbl and c.column_name = r.col
    );

    if missing is not null then
        raise exception 'Migrasi dibatalkan, tidak ada yang diubah. Kolom/tabel tidak ditemukan: %', missing
            using hint = 'Jalankan supabase/audit/02_check_required_columns.sql dan kirim hasilnya ke developer.';
    end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 1. Role helper functions (in a schema PostgREST does not expose)
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.dashboard_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select lower(trim(p.role::text))
    from public.profiles p
    where p.id = (select auth.uid())
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(private.dashboard_role() in ('admin', 'superadmin'), false)
$$;

create or replace function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(private.dashboard_role() = 'superadmin', false)
$$;

revoke all on function private.dashboard_role() from public;
revoke all on function private.is_admin() from public;
revoke all on function private.is_superadmin() from public;
grant execute on function private.dashboard_role() to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_superadmin() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Enable RLS and drop the existing (unreviewed) policies on app tables
-- -----------------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.news                 enable row level security;
alter table public.agendas              enable row level security;
alter table public.pengurus             enable row level security;
alter table public.divisions            enable row level security;
alter table public.alumni               enable row level security;
alter table public.products             enable row level security;
alter table public.aspirations          enable row level security;
alter table public.dad_registrations    enable row level security;
alter table public.site_settings        enable row level security;
alter table public.organization_profile enable row level security;
alter table public.system_logs          enable row level security;

do $$
declare
    r record;
begin
    for r in
        select schemaname, tablename, policyname
        from pg_policies
        where schemaname = 'public'
          and tablename = any (array[
              'profiles', 'news', 'agendas', 'pengurus', 'divisions', 'alumni', 'products',
              'aspirations', 'dad_registrations', 'site_settings', 'organization_profile', 'system_logs'
          ])
    loop
        execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    end loop;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. profiles: a user may read only their own row; nobody may change roles via the API.
--    Account management goes through /api/users (service role), which bypasses RLS.
-- -----------------------------------------------------------------------------
create policy "profiles: read own row"
    on public.profiles for select to authenticated
    using (id = (select auth.uid()));

revoke insert, update, delete on public.profiles from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. news: public reads published articles; admins manage everything.
-- -----------------------------------------------------------------------------
create policy "news: public reads published"
    on public.news for select to anon, authenticated
    using (status = 'published' or (select private.is_admin()));
create policy "news: admin insert" on public.news for insert to authenticated
    with check ((select private.is_admin()));
create policy "news: admin update" on public.news for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "news: admin delete" on public.news for delete to authenticated
    using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- 5. Public catalogue tables: anyone reads, admins write.
-- -----------------------------------------------------------------------------
create policy "agendas: public read" on public.agendas for select to anon, authenticated using (true);
create policy "agendas: admin insert" on public.agendas for insert to authenticated
    with check ((select private.is_admin()));
create policy "agendas: admin update" on public.agendas for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "agendas: admin delete" on public.agendas for delete to authenticated
    using ((select private.is_admin()));

create policy "pengurus: public read" on public.pengurus for select to anon, authenticated using (true);
create policy "pengurus: admin insert" on public.pengurus for insert to authenticated
    with check ((select private.is_admin()));
create policy "pengurus: admin update" on public.pengurus for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "pengurus: admin delete" on public.pengurus for delete to authenticated
    using ((select private.is_admin()));

create policy "divisions: public read" on public.divisions for select to anon, authenticated using (true);
create policy "divisions: admin insert" on public.divisions for insert to authenticated
    with check ((select private.is_admin()));
create policy "divisions: admin update" on public.divisions for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "divisions: admin delete" on public.divisions for delete to authenticated
    using ((select private.is_admin()));

create policy "alumni: public read" on public.alumni for select to anon, authenticated using (true);
create policy "alumni: admin insert" on public.alumni for insert to authenticated
    with check ((select private.is_admin()));
create policy "alumni: admin update" on public.alumni for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "alumni: admin delete" on public.alumni for delete to authenticated
    using ((select private.is_admin()));

create policy "products: public read" on public.products for select to anon, authenticated using (true);
create policy "products: admin insert" on public.products for insert to authenticated
    with check ((select private.is_admin()));
create policy "products: admin update" on public.products for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "products: admin delete" on public.products for delete to authenticated
    using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- 6. aspirations: public may submit (insert only, as unread, no admin note); admins triage.
-- -----------------------------------------------------------------------------
create policy "aspirations: public submit" on public.aspirations for insert to anon, authenticated
    with check (
        (select private.is_admin())
        or (status = 'unread' and coalesce(admin_note, '') = '')
    );
create policy "aspirations: admin read" on public.aspirations for select to authenticated
    using ((select private.is_admin()));
create policy "aspirations: admin update" on public.aspirations for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "aspirations: admin delete" on public.aspirations for delete to authenticated
    using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- 7. dad_registrations (personal data): public may register (insert only);
--    only admins can read, verify or delete. Submitters cannot pre-verify themselves
--    or point the photo / payment proof at arbitrary URLs.
-- -----------------------------------------------------------------------------
create policy "dad_registrations: public register" on public.dad_registrations for insert to anon, authenticated
    with check (
        (select private.is_admin())
        or (
            (status is null or status = 'pending')
            and (foto_url is null
                 or foto_url like 'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/%')
            and (bukti_pembayaran_path is null
                 or bukti_pembayaran_path ~ '^[A-Za-z0-9._-]+$')
        )
    );
create policy "dad_registrations: admin read" on public.dad_registrations for select to authenticated
    using ((select private.is_admin()));
create policy "dad_registrations: admin update" on public.dad_registrations for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "dad_registrations: admin delete" on public.dad_registrations for delete to authenticated
    using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- 8. site_settings: public reads the two keys the site needs; admins may toggle
--    DAD registration; only superadmins change web_settings or other keys.
-- -----------------------------------------------------------------------------
create policy "site_settings: public read" on public.site_settings for select to anon, authenticated
    using (key in ('is_dad_open', 'web_settings') or (select private.is_admin()));
create policy "site_settings: insert" on public.site_settings for insert to authenticated
    with check ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'));
create policy "site_settings: update" on public.site_settings for update to authenticated
    using ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'))
    with check ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'));
create policy "site_settings: superadmin delete" on public.site_settings for delete to authenticated
    using ((select private.is_superadmin()));

-- -----------------------------------------------------------------------------
-- 9. organization_profile: public reads; only superadmins edit (dashboard/organisasi).
-- -----------------------------------------------------------------------------
create policy "organization_profile: public read" on public.organization_profile for select to anon, authenticated
    using (true);
create policy "organization_profile: superadmin insert" on public.organization_profile for insert to authenticated
    with check ((select private.is_superadmin()));
create policy "organization_profile: superadmin update" on public.organization_profile for update to authenticated
    using ((select private.is_superadmin())) with check ((select private.is_superadmin()));

-- -----------------------------------------------------------------------------
-- 10. system_logs: admins read and append; nobody edits or deletes via the API.
--     Login events are written server-side with the service role (bypasses RLS).
-- -----------------------------------------------------------------------------
create policy "system_logs: admin read" on public.system_logs for select to authenticated
    using ((select private.is_admin()));
create policy "system_logs: admin append" on public.system_logs for insert to authenticated
    with check ((select private.is_admin()));

revoke update, delete on public.system_logs from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 11. Storage buckets
-- -----------------------------------------------------------------------------
-- Payment proofs are financial documents: private, served to admins via signed URLs.
update storage.buckets
set public = false,
    file_size_limit = 5 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'application/pdf']
where id = 'dad_payments';

-- Registrant photos stay public (used on the generated ID card) but are limited.
update storage.buckets
set file_size_limit = 10 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
where id = 'dad_photos';

do $$
declare
    r record;
    app_buckets text[] := array[
        'alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets',
        'news_images', 'dad_photos', 'dad_payments'
    ];
    body text;
begin
    for r in
        select policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as expr
        from pg_policies
        where schemaname = 'storage' and tablename = 'objects'
    loop
        body := r.expr;
        -- Drop policies that mention one of our buckets, or that are not scoped to any bucket
        -- (those would apply to our buckets too, because permissive policies are OR-ed).
        if body !~ 'bucket_id'
           or exists (select 1 from unnest(app_buckets) b where position(quote_literal(b) in body) > 0) then
            execute format('drop policy %I on storage.objects', r.policyname);
        end if;
    end loop;
end
$$;

-- Admins fully manage objects in the app's buckets.
create policy "app buckets: admin read" on storage.objects for select to authenticated
    using (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets',
                      'news_images', 'dad_photos', 'dad_payments')
        and (select private.is_admin())
    );
create policy "app buckets: admin upload" on storage.objects for insert to authenticated
    with check (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets',
                      'news_images', 'dad_photos', 'dad_payments')
        and (select private.is_admin())
    );
create policy "app buckets: admin update" on storage.objects for update to authenticated
    using (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets',
                      'news_images', 'dad_photos', 'dad_payments')
        and (select private.is_admin())
    )
    with check (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets',
                      'news_images', 'dad_photos', 'dad_payments')
        and (select private.is_admin())
    );
create policy "app buckets: admin delete" on storage.objects for delete to authenticated
    using (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets',
                      'news_images', 'dad_photos', 'dad_payments')
        and (select private.is_admin())
    );

-- The public DAD form may upload (never list, read back, overwrite or delete)
-- one flat object per file into the two registration buckets.
create policy "dad buckets: public upload" on storage.objects for insert to anon, authenticated
    with check (
        bucket_id in ('dad_photos', 'dad_payments')
        and position('/' in name) = 0
    );

commit;
