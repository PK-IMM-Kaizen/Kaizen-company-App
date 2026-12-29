-- Rollback 20261228000200_harden_handle_new_user.sql. DRAFT, jalankan hanya bila 0200 menimbulkan masalah.
-- Mengembalikan definisi produksi sebelum 0200 (pg_get_functiondef, 28 Des 2026), termasuk
-- kelemahannya: role 'admin', tanpa search_path, EXECUTE untuk PUBLIC/anon/authenticated.
-- Guard profiles (20261228000000) tetap menetralkan role 'admin' untuk insert non-trusted.
begin;
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $function$
BEGIN
  INSERT INTO public.profiles (id, email, role)
  VALUES (new.id, new.email, 'admin')
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$function$;
alter function public.handle_new_user() reset search_path;
grant execute on function public.handle_new_user() to public, anon, authenticated, service_role;
commit;
