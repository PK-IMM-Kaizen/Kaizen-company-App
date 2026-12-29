-- Hardening DB kecil (FINAL_AUDIT O6, O7, O8). Idempoten.
-- Rollback: supabase/rollback/20261229000100_down.sql

-- O6: identitas pelaku di system_logs diisi server dari sesi, bukan dari browser.
-- Insert dari dashboard (JWT pengguna) selalu ditimpa dengan email akun dan nama profil.
-- Insert tanpa sesi pengguna (route server dengan service role, mis. log login gagal) dibiarkan.
create or replace function private.system_logs_set_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := (select auth.uid());
    v_email text;
    v_name text;
begin
    if v_uid is null then
        return new;
    end if;
    select u.email into v_email from auth.users u where u.id = v_uid;
    select nullif(trim(p.full_name), '') into v_name from public.profiles p where p.id = v_uid;
    new.user_email := v_email;
    new.admin_name := coalesce(v_name, v_email, 'Admin');
    return new;
end;
$$;

revoke all on function private.system_logs_set_actor() from public, anon, authenticated;

drop trigger if exists system_logs_set_actor on public.system_logs;
create trigger system_logs_set_actor
    before insert on public.system_logs
    for each row execute function private.system_logs_set_actor();

-- O7: fungsi baru buatan postgres tidak lagi otomatis bisa dieksekusi anon/authenticated.
-- Default EXECUTE ke PUBLIC hanya bisa dicabut secara global (tanpa IN SCHEMA).
-- Akibatnya: fungsi baru (di schema mana pun) wajib GRANT EXECUTE eksplisit ke role yang butuh.
-- Fungsi yang sudah ada tidak berubah. Default milik supabase_admin tidak bisa diubah pengguna.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- Produksi juga punya default ACL postgres di schema storage (anon, authenticated, service_role; cek read-only
-- 29 Des 2026). postgres kini tidak punya CREATE di storage, tetapi aturan ini tetap dicabut agar tidak aktif
-- bila hak itu berubah. service_role tetap. Fungsi internal Storage milik supabase_storage_admin, jadi tidak terdampak.
alter default privileges for role postgres in schema storage revoke execute on functions from anon, authenticated;

-- O8: batas ukuran dan MIME untuk bucket konten publik (berlaku untuk upload baru).
-- File terbesar yang ada 4,8 MB; semua jpeg/png (cek read-only 29 Des 2026). SVG sengaja tidak diizinkan.
update storage.buckets
set file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
where id in ('ekowir_images', 'news_images', 'organization-assets', 'pengurus_photos');
