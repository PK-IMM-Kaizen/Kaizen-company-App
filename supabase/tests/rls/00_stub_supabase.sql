-- LOCAL TEST ONLY. Minimal emulation of the Supabase pieces the migration relies on
-- (roles, auth.uid(), storage tables) plus app tables with the columns the code uses.
-- Column types are inferred from the source code, not taken from production.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
-- Login roles Supabase: Auth (GoTrue) dan PostgREST. Dipakai test guard role profiles.
create role supabase_auth_admin nologin;
create role authenticator nologin;
grant service_role, anon, authenticated to authenticator;

create schema auth;
create table auth.users (id uuid primary key, email text, banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true)::json ->> 'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema auth to supabase_auth_admin;
grant insert, select on auth.users to supabase_auth_admin;

create schema storage;
create table storage.buckets (
    id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
    name text, owner uuid
);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

create table public.profiles (id uuid primary key references auth.users(id), email text, role text default 'admin', is_active boolean default true);
create table public.news (id serial primary key, title text, slug text, content text, status text);
create table public.agendas (id uuid primary key default gen_random_uuid(), title text);
create table public.pengurus (id uuid primary key default gen_random_uuid(), name text, position text);
create table public.divisions (id uuid primary key default gen_random_uuid(), name text, description text);
create table public.alumni (id uuid primary key default gen_random_uuid(), name text);
create table public.products (id uuid primary key default gen_random_uuid(), name text, price numeric);
create table public.aspirations (id serial primary key, nama text, kategori text, pesan text, status text, admin_note text, created_at timestamptz default now());
create table public.dad_registrations (
    id uuid primary key default gen_random_uuid(), nama_lengkap text, nomor_hp text, nim text,
    tempat_tanggal_lahir text, asal text, alamat_sekarang text, prodi text,
    foto_url text, bukti_pembayaran_path text, status_pembayaran text, created_at timestamptz default now() -- sama dengan produksi: belum ada kolom status
);
create table public.site_settings (key text primary key, value jsonb);
create table public.organization_profile (id int primary key, name text);
create table public.system_logs (id serial primary key, admin_name text, user_email text, action text, target text, type text, module text, details text, created_at timestamptz default now());

-- Supabase's default grants: every table is reachable; RLS is the only guard.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

-- SIMULATED insecure baseline, modelled on Supabase's dashboard policy templates
-- ("Enable ... for authenticated users only"). This is NOT the production state, which
-- has not been inspected; it exists so the tests prove the migration replaces such policies.
do $$
declare t text;
begin
    foreach t in array array['profiles','news','agendas','pengurus','divisions','alumni','products',
                             'aspirations','dad_registrations','site_settings','organization_profile','system_logs']
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('create policy "Enable read access for all users" on public.%I for select using (true)', t);
        execute format('create policy "Enable all for authenticated users only" on public.%I for all to authenticated using (true) with check (true)', t);
    end loop;
end $$;
create policy "Enable insert for anon" on public.aspirations for insert to anon with check (true);
create policy "Enable insert for anon" on public.dad_registrations for insert to anon with check (true);
create policy "Enable insert for anon" on public.system_logs for insert to anon with check (true);
create policy "Enable update own profile" on public.profiles for update to authenticated using (id = auth.uid());

insert into storage.buckets (id, name, public) values
    ('alumni_photos','alumni_photos',true), ('pengurus_photos','pengurus_photos',true),
    ('ekowir_images','ekowir_images',true), ('organization-assets','organization-assets',true),
    ('news_images','news_images',true), ('dad_photos','dad_photos',true),
    ('dad_payments','dad_payments',true), ('unrelated_bucket','unrelated_bucket',false);
create policy "global anon all" on storage.objects for all to anon, authenticated using (true) with check (true);
create policy "dad payments public read" on storage.objects for select using (bucket_id = 'dad_payments');
create policy "unrelated bucket owner read" on storage.objects for select to authenticated
    using (bucket_id = 'unrelated_bucket' and owner = auth.uid());
