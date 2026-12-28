-- =============================================================================
-- READ-ONLY. Cek apakah akun yang mendaftar sendiri bisa (atau sudah) mendapat role dashboard.
-- Jalankan di Supabase SQL Editor. Tidak ada yang diubah. Hasilnya tidak berisi password.
-- Jalankan per blok (blok = satu query), simpan hasil tiap blok.
-- =============================================================================

-- 1. Definisi kolom profiles. PERHATIKAN baris role: column_default dan is_nullable.
--    BAHAYA bila column_default berisi 'admin' atau 'superadmin'.
select column_name, data_type, udt_name, column_default, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

-- 2. Trigger di auth.users (pembuat profil saat akun dibuat / mendaftar).
select t.tgname, p.proname as function_name, n2.nspname as function_schema,
       pg_get_triggerdef(t.oid) as trigger_def
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
join pg_namespace n2 on n2.oid = p.pronamespace
where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal;

-- 3. Isi fungsi trigger tersebut. Cari kata 'role' dan nilai yang diisikan.
--    BAHAYA bila fungsi mengisi role = 'admin' / 'superadmin' untuk setiap akun baru.
select n.nspname as schema, p.proname as name, p.prosecdef as security_definer,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.oid in (
    select t.tgfoid from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n3 on n3.oid = c.relnamespace
    where n3.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal
);

-- 4. Trigger di public.profiles (setelah migrasi 20261228000000 harus ada guard_profile_role).
select tgname, pg_get_triggerdef(t.oid)
from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'profiles' and not t.tgisinternal;

-- 5. INDIKASI ESKALASI: akun ber-role dashboard yang TIDAK dibuat lewat /api/users.
--    /api/users membuat akun dengan email_confirm = true, sehingga confirmation_sent_at kosong.
--    Akun yang mendaftar sendiri lewat signUp() biasanya punya confirmation_sent_at.
--    Setiap baris di sini perlu ditinjau manual oleh superadmin. JANGAN dihapus dulu: simpan sebagai bukti.
select u.id, u.email, u.created_at, u.confirmation_sent_at, u.email_confirmed_at,
       u.last_sign_in_at, u.banned_until, p.role
from auth.users u
join public.profiles p on p.id = u.id
where lower(trim(p.role::text)) in ('admin', 'superadmin')
  and u.confirmation_sent_at is not null
order by u.created_at desc;

-- 6. Ringkasan: jumlah akun per role, dan akun Auth tanpa baris profiles.
select coalesce(lower(trim(role::text)), '<null>') as role, count(*) from public.profiles group by 1 order by 1;
select count(*) as auth_users_without_profile
from auth.users u left join public.profiles p on p.id = u.id where p.id is null;

-- 7. Akun ber-role dashboard yang pernah masuk, tetapi tidak tercatat login lewat /login
--    (login lewat /api/auth/login selalu menulis system_logs 'Login Berhasil'). Akun yang
--    memakai API Supabase langsung tidak akan punya log ini.
select u.email, p.role, u.last_sign_in_at,
       (select max(l.created_at) from public.system_logs l
        where l.user_email = u.email and l.action = 'Login Berhasil') as last_dashboard_login
from auth.users u join public.profiles p on p.id = u.id
where lower(trim(p.role::text)) in ('admin', 'superadmin')
order by u.last_sign_in_at desc nulls last;
