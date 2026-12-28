-- Fixture lokal yang meniru kondisi produksi SEBELUM Migrasi B, berdasarkan
-- docs/security/SUPABASE_SECURITY_AUDIT.md (audit read-only 28 Des 2026).
-- Hanya bagian yang disentuh atau dibaca Migrasi B. Bukan salinan schema Supabase.
-- Variabel psql: value_type = boolean (produksi) | jsonb (varian kompatibilitas).

-- Role Supabase
do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

-- auth
create schema auth;
create table auth.users (
    id uuid primary key,
    email text,
    banned_until timestamptz
);
create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- storage
create schema storage;
create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
);
create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid
);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('dad_payments', 'dad_payments', false, 5242880,
        array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','application/pdf']),
    ('dad_photos', 'dad_photos', true, 10485760,
        array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif']),
    ('ekowir_images', 'ekowir_images', true, null, null),
    ('news_images', 'news_images', true, null, null),
    ('organization-assets', 'organization-assets', true, null, null),
    ('pengurus_photos', 'pengurus_photos', true, null, null);

-- public
create table public.profiles (
    id uuid primary key references auth.users (id),
    email text not null,
    full_name text,
    superadmin text not null default 'admin',
    role text,
    is_active boolean default true
);
create table public.dad_registrations (
    id uuid primary key default gen_random_uuid(),
    nama_lengkap text not null,
    asal text not null,
    tempat_tanggal_lahir text not null,
    alamat_sekarang text not null,
    prodi text not null,
    created_at timestamptz not null default timezone('utc', now()),
    foto_url text,
    nim text,
    bukti_pembayaran_path text,
    status_pembayaran text not null default 'menunggu',
    nomor_hp text not null default '',
    status text not null default 'pending' check (status in ('pending', 'verified', 'rejected'))
);
create table public.site_settings (
    key text primary key,
    value :value_type not null
);

alter table public.profiles enable row level security;
alter table public.dad_registrations enable row level security;
alter table public.site_settings enable row level security;

-- Grant seperti produksi (audit S9): tabel publik penuh untuk anon/authenticated, profiles tanpa tulis.
grant usage on schema public to anon, authenticated, service_role;
grant all on public.dad_registrations, public.site_settings to anon, authenticated, service_role;
grant select, references, trigger, truncate, maintain on public.profiles to anon, authenticated;
grant all on public.profiles to service_role;

-- private: definisi persis dari produksi (pg_get_functiondef)
create schema private;
grant usage on schema private to anon, authenticated, service_role;

create function private.dashboard_role() returns text language sql stable security definer set search_path = '' as $$
    select lower(trim(p.role::text))
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (select auth.uid())
      and (u.banned_until is null or u.banned_until <= now())
$$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce(private.dashboard_role() in ('admin', 'superadmin'), false)
$$;
create function private.is_superadmin() returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce(private.dashboard_role() = 'superadmin', false)
$$;
revoke all on function private.dashboard_role(), private.is_admin(), private.is_superadmin() from public;
grant execute on function private.dashboard_role(), private.is_admin(), private.is_superadmin() to anon, authenticated;

-- Policy produksi sebelum Migrasi B (pg_policies, audit)
create policy "profiles: read own row" on public.profiles for select to authenticated
    using (id = (select auth.uid()));

create policy "dad_registrations: admin delete" on public.dad_registrations for delete to authenticated
    using ((select private.is_admin()));
create policy "dad_registrations: admin read" on public.dad_registrations for select to authenticated
    using ((select private.is_admin()));
create policy "dad_registrations: admin update" on public.dad_registrations for update to authenticated
    using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "dad_registrations: public register" on public.dad_registrations for insert to anon, authenticated
    with check ((select private.is_admin()) or (((status is null) or (status = 'pending'))
        and ((foto_url is null) or (foto_url like 'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/%'))
        and ((bukti_pembayaran_path is null) or (bukti_pembayaran_path ~ '^[A-Za-z0-9._-]+$'))));

create policy "site_settings: insert" on public.site_settings for insert to authenticated
    with check ((select private.is_superadmin()) or ((select private.is_admin()) and (key = 'is_dad_open')));
create policy "site_settings: public read" on public.site_settings for select to anon, authenticated
    using ((key = any (array['is_dad_open', 'web_settings'])) or (select private.is_admin()));
create policy "site_settings: superadmin delete" on public.site_settings for delete to authenticated
    using ((select private.is_superadmin()));
create policy "site_settings: update" on public.site_settings for update to authenticated
    using ((select private.is_superadmin()) or ((select private.is_admin()) and (key = 'is_dad_open')))
    with check ((select private.is_superadmin()) or ((select private.is_admin()) and (key = 'is_dad_open')));

create policy "Allow public upload payment proof" on storage.objects for insert to public
    with check (bucket_id = 'nama_bucket_kamu');
create policy "app buckets: admin delete" on storage.objects for delete to authenticated
    using ((bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments'])) and (select private.is_admin()));
create policy "app buckets: admin read" on storage.objects for select to authenticated
    using ((bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments'])) and (select private.is_admin()));
create policy "app buckets: admin update" on storage.objects for update to authenticated
    using ((bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments'])) and (select private.is_admin()))
    with check ((bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments'])) and (select private.is_admin()));
create policy "app buckets: admin upload" on storage.objects for insert to authenticated
    with check ((bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments'])) and (select private.is_admin()));
create policy "dad buckets: public upload" on storage.objects for insert to anon, authenticated
    with check ((bucket_id = any (array['dad_photos','dad_payments'])) and (position('/' in name) = 0));

-- Data dummy (bukan data produksi)
insert into auth.users (id, email, banned_until) values
    ('00000000-0000-0000-0000-0000000000a1', 'super@test.local', null),
    ('00000000-0000-0000-0000-0000000000a2', 'admin@test.local', null),
    ('00000000-0000-0000-0000-0000000000a3', 'norole@test.local', null),
    ('00000000-0000-0000-0000-0000000000a4', 'banned@test.local', now() + interval '30 days');
insert into public.profiles (id, email, superadmin, role) values
    ('00000000-0000-0000-0000-0000000000a1', 'super@test.local', 'superadmin', 'superadmin'),
    ('00000000-0000-0000-0000-0000000000a2', 'admin@test.local', 'admin', 'admin'),
    ('00000000-0000-0000-0000-0000000000a3', 'norole@test.local', 'admin', null),
    ('00000000-0000-0000-0000-0000000000a4', 'banned@test.local', 'admin', 'admin');

insert into public.dad_registrations (nama_lengkap, asal, tempat_tanggal_lahir, alamat_sekarang, prodi, foto_url, bukti_pembayaran_path) values
    ('Uji Satu', 'X', 'Y, 1 Januari 2005', 'Z', 'P',
        'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/1700000000000-uji-satu.jpg', '1700000000000-uji-satu.pdf'),
    ('Uji Dua', 'X', 'Y, 2 Januari 2005', 'Z', 'P',
        'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/1700000000001-uji-dua.jpg', '1700000000001-uji-dua.pdf');

insert into storage.objects (bucket_id, name) values
    ('dad_photos', '1700000000000-uji-satu.jpg'),
    ('dad_photos', '1700000000001-uji-dua.jpg'),
    ('dad_payments', '1700000000000-uji-satu.pdf'),
    ('dad_payments', '1700000000001-uji-dua.pdf'),
    ('news_images', 'cover.jpg'),
    ('pengurus_photos', 'ketua.jpg');

-- Produksi: hanya is_dad_open = false. to_jsonb(false) di varian jsonb = false.
insert into public.site_settings (key, value) values ('is_dad_open', 'false');
