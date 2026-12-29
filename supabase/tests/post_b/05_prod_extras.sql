-- Bagian produksi yang tidak ada di fixture Migrasi B, tetapi disentuh migrasi 0200-0500.
-- Sumber: MCP read-only 28 Des 2026 (pg_get_functiondef, pg_trigger, aclexplode).

-- Supabase Auth menulis auth.users sebagai supabase_auth_admin (session_user saat trigger jalan).
do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin login noinherit; end if;
end $$;
grant usage on schema auth to supabase_auth_admin;
grant select, insert on auth.users to supabase_auth_admin;

-- Default privileges Supabase: tabel baru buatan postgres otomatis di-grant penuh.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;

-- Tabel yang dibutuhkan migrasi 20261228000000 (sudah diterapkan di produksi).
create table public.aspirations (id serial primary key, nama text, kategori text, pesan text, status text, admin_note text, created_at timestamptz);
alter table public.aspirations enable row level security;
grant all on public.aspirations to anon, authenticated, service_role;
grant usage on sequence public.aspirations_id_seq to anon, authenticated, service_role;

-- handle_new_user persis seperti produksi sekarang: role 'admin', tanpa search_path, EXECUTE default (PUBLIC).
create function public.handle_new_user() returns trigger language plpgsql security definer as $function$
BEGIN
  INSERT INTO public.profiles (id, email, role)
  VALUES (new.id, new.email, 'admin')
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$function$;
grant execute on function public.handle_new_user() to anon, authenticated, service_role;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
