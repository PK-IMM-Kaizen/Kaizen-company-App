-- DB lokal untuk uji V1 dengan Storage API dan PostgREST sungguhan. Data dummy saja.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password 'local-test-only';
grant anon, authenticated, service_role to authenticator;
create table public.dad_registrations (
    id uuid primary key default gen_random_uuid(),
    foto_url text,
    bukti_pembayaran_path text
);
create unique index dad_registrations_bukti_path_key on public.dad_registrations (bukti_pembayaran_path) where bukti_pembayaran_path is not null;
alter table public.dad_registrations enable row level security;
grant usage on schema public to anon, authenticated, service_role;
grant all on public.dad_registrations to service_role;
