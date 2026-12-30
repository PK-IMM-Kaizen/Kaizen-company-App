# Rekomendasi Keamanan

Checklist umum untuk pengelola. Halaman ini tidak mencatat status Production; status dan prioritas dikelola secara internal oleh pemilik proyek.

## 1. Checklist konfigurasi Production

- [ ] Pendaftaran akun publik Supabase Auth dimatikan; akun pengurus dibuat lewat `/api/users`.
- [ ] RLS aktif di semua tabel `public`; tidak ada policy tulis `using (true)`.
- [ ] Bucket DAD privat; bucket publik punya batas MIME dan ukuran.
- [ ] Hanya role `admin`/`superadmin` di `profiles`; tidak ada akun yang tidak dikenal.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` hanya di environment Production, tidak pernah sebagai `NEXT_PUBLIC_`, dan tidak di Preview.
- [ ] `LOGIN_GUARD_SECRET` diisi (minimal 32 byte acak).
- [ ] `npm audit` bersih dan Next.js di patch terbaru.
- [ ] Pengaturan password Supabase Auth mengikuti [panduan Supabase](https://supabase.com/docs/guides/auth/password-security).
- [ ] Supabase Security Advisor ditinjau berkala.

## 2. Praktik yang dianjurkan

- Lindungi akun dashboard dengan password kuat yang berbeda per layanan, dan pertimbangkan autentikasi dua faktor.
- Batasi percobaan login dan pengiriman form publik dengan penyimpanan hitungan yang dipakai bersama semua instance, atau dengan CAPTCHA.
- Tulis log audit dari trigger database memakai `auth.uid()`, bukan dari browser.
- Pindahkan penulisan admin ke Route Handler yang memeriksa ulang role; RLS tetap pengaman terakhir.
- Gunakan API key Supabase format baru (publishable / secret) agar bisa dirotasi terpisah.
- Tetapkan masa simpan data pendaftar DAD dan bukti pembayaran sesuai UU PDP No. 27/2022.

## 3. Rencana pemeliharaan

| Frekuensi | Tugas |
|---|---|
| Mingguan | `npm audit`; pantau advisory `next` dan `@supabase/*` |
| Setiap rilis | `npx tsc --noEmit`, `npm run build`, `npm test`, `bash supabase/tests/rls/run.sh` |
| Bulanan | Pemindaian secret dan SAST; tinjau akun Auth; Security Advisor |
| Triwulanan | Tinjau role dan hapus pengurus yang tidak aktif; periksa cakupan env var |
| Setiap tabel baru | Aktifkan RLS di migrasi yang sama dan perluas `supabase/tests/rls/20_access_matrix.sql` |
