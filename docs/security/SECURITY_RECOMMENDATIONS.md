# Rekomendasi Keamanan

## 1. Lakukan sekarang (butuh tindakan atau persetujuan Anda)

| # | Tindakan | Tempat | Dampak ke pengguna |
|---|---|---|---|
| 1 | **Matikan pendaftaran akun publik** | Supabase → Authentication → Sign In / Providers | Tidak ada: admin dibuat lewat `/api/users` |
| 2 | Jalankan `supabase/audit/01_inspect_current_security.sql`, simpan hasilnya, lalu tinjau query 3, 6, 7, dan 8 (policy yang terlalu longgar, role bawaan dari trigger pendaftaran, akun yang mendaftar sendiri) | Supabase SQL editor (read-only) | Tidak ada |
| 3 | Hapus atau nonaktifkan akun hasil daftar sendiri yang ditemukan query 8 | Dashboard → Users | Tidak ada bagi admin yang sah |
| 4 | Deploy branch ini ke Preview, uji login dan semua halaman dashboard, lalu deploy ke produksi | Vercel | Lihat "Perubahan perilaku" di dokumen perbaikan |
| 5 | Terapkan `supabase/migrations/20261210000000_security_hardening.sql` ke branch Supabase atau project staging, uji, lalu ke produksi | Supabase | Fitur admin/publik tidak berubah jika pengujian lulus |
| 6 | Isi `LOGIN_GUARD_SECRET` (minimal 32 byte acak) di Vercel agar penjaga login tidak lagi memakai ulang service-role key | Env Vercel | Tidak ada |
| 7 | Pastikan environment variable **Preview** tidak berisi `SUPABASE_SERVICE_ROLE_KEY` produksi; aktifkan Vercel Deployment Protection untuk preview | Vercel | Preview jadi butuh login |

## 2. Perbaikan berikutnya

* **CAPTCHA untuk penulisan publik dan login** (KZN-09, KZN-10). Aktifkan CAPTCHA Supabase Auth (Cloudflare Turnstile atau hCaptcha) untuk sign-in. Jika pengiriman aspirasi dan DAD dipindah ke Route Handler dengan verifikasi Turnstile dan rate limiter bersama, policy INSERT untuk anon bisa dihapus sepenuhnya.
* **Penyimpanan rate limit bersama** untuk `/api/auth/login`: penyimpanan in-memory hanya berlaku per instance Vercel. Gunakan rate limiting di WAF Vercel atau limiter berbasis KV.
* **MFA (TOTP) untuk superadmin.** Supabase Auth mendukungnya; wajibkan `aal2` untuk `/api/users` dan halaman superadmin.
* **Buat `PATCH /api/users/status`** (KZN-14) dengan `auth.admin.updateUserById(id, { ban_duration })` ditambah `profiles.is_active`, dan buat `private.dashboard_role()` mengembalikan null untuk profil yang nonaktif.
* **Log audit berbasis trigger** (KZN-15). Trigger `AFTER INSERT/UPDATE/DELETE` yang mencatat `auth.uid()` tidak bisa dipalsukan dari client. Setelah itu policy INSERT di `system_logs` bisa dicabut.
* **File upload yatim:** job terjadwal, misalnya fungsi cron Supabase, yang menghapus objek `dad_photos` dan `dad_payments` yang tidak punya baris `dad_registrations` dan berumur lebih dari 24 jam.
* **Tegakkan CSP** setelah seminggu mode Report-Only tanpa pelanggaran yang sah. Ke depannya, pertimbangkan nonce seperti di [panduan CSP Next.js](https://nextjs.org/docs/app/guides/content-security-policy) untuk menghilangkan `'unsafe-inline'` pada script (konsekuensinya, halaman harus dirender dinamis).
* **Migrasi ke API key Supabase yang baru** (publishable / secret). Key ini bisa dirotasi tanpa downtime, dan key legacy JWT kemudian bisa dinonaktifkan. Setelah itu rotasi service-role key sebagai kebiasaan baik. Tidak ditemukan kebocoran, jadi ini tidak darurat.
* **Lapisan data di sisi server untuk dashboard:** pindahkan penulisan admin dari pemanggilan browser ke Route Handler atau Server Action yang mengecek ulang role, mengikuti pola Data Access Layer di panduan keamanan data Next.js. RLS tetap menjadi pengaman terakhir.
* **Minimalisasi data:** tetapkan masa simpan untuk `dad_registrations` dan bukti pembayaran, yang berisi data pribadi dan tunduk pada UU PDP No. 27/2022, lalu hapus setelah verifikasi kegiatan selesai.

## 3. Checklist keamanan produksi

- [ ] Pendaftaran akun publik dimatikan
- [ ] RLS aktif di semua tabel `public` (query audit 1); tidak ada policy tulis `using (true)` (query 3)
- [ ] Bucket `dad_payments` privat; ada batas MIME dan ukuran di bucket anonim
- [ ] Hanya role `admin`/`superadmin` yang ada di `profiles`; tidak ada akun yang tidak dikenal
- [ ] `SUPABASE_SERVICE_ROLE_KEY` hanya ada di environment Production (dan, bila perlu, environment staging terpisah), tidak pernah sebagai `NEXT_PUBLIC_`
- [ ] `LOGIN_GUARD_SECRET` sudah diisi
- [ ] Vercel Deployment Protection aktif untuk preview
- [ ] `npm audit` bersih, Next.js di patch terbaru
- [ ] CSP dipindah dari Report-Only ke mode ditegakkan
- [ ] Supabase Auth: perlindungan password bocor aktif dan panjang password minimal ≥ 8 (Authentication → Policies)
- [ ] Supabase Security Advisor (Dashboard → Advisors) tidak menunjukkan error

## 4. Rencana pemeliharaan

| Frekuensi | Tugas |
|---|---|
| Mingguan | `npm audit`; pantau GitHub advisory untuk `next` dan `@supabase/*` |
| Setiap rilis | `npx tsc --noEmit`, `npm run build`, `bash supabase/tests/rls/run.sh` (perluas matriks setiap kali menambah tabel atau bucket) |
| Bulanan | gitleaks + Semgrep (perintahnya ada di laporan pengujian); tinjau `auth.users` untuk akun yang tidak dikenal; Supabase Security Advisor |
| Triwulanan | Tinjau daftar role dan hapus pengurus yang sudah tidak aktif; ganti password admin; periksa cakupan env var di Vercel |
| Setiap tabel baru | Aktifkan RLS di migrasi yang sama, tambahkan policy, dan perluas `20_access_matrix.sql`. Jangan pernah membuat policy yang hanya mengecek `authenticated` |

Workflow GitHub Actions yang menjalankan `npm audit --audit-level=high`, gitleaks, dan harness RLS di setiap PR akan mengotomatiskan sebagian besar tugas di atas.
