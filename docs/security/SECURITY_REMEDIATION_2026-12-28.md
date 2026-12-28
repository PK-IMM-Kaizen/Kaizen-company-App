# Remediasi Keamanan — 28 Desember 2026

Laporan ini melanjutkan [SECURITY_AUDIT.md](SECURITY_AUDIT.md) dan [SECURITY_REMEDIATION.md](SECURITY_REMEDIATION.md).
Semua perubahan masih di working tree: belum di-commit, belum di-deploy, dan belum ada migrasi yang dijalankan ke produksi.
Pengujian dilakukan di laptop (Postgres sementara di Docker, server Next.js lokal). Tidak ada query, perubahan, atau test yang dijalankan ke Supabase produksi.

> Sistem ini **tidak** dinyatakan aman sepenuhnya. Ada pemeriksaan penting yang hanya bisa dilakukan pemilik project di produksi (lihat §8 dan §10).

## 1. Ringkasan

| # | Temuan | Tingkat | Status |
|---|---|---|---|
| N1 | Akun yang mendaftar sendiri berpotensi langsung menjadi admin (role default/trigger produksi tidak diketahui, pendaftaran publik aktif) | **Critical (potensial, belum terverifikasi)** | Diperbaiki di migrasi, **belum diterapkan** |
| 1 | Pendaftaran DAD tetap diterima setelah ditutup | High | Diperbaiki (kode + migrasi) |
| 3 | Upload anonim tanpa batas ke bucket DAD | High | Diperbaiki (kode + migrasi) |
| A1 | Pendaftar yang dihapus "permanen" masih meninggalkan foto & bukti bayar | High (data pribadi) | Diperbaiki (kode) |
| N3 | Foto wajah pendaftar ada di bucket publik | Medium | Diperbaiki (kode + migrasi) |
| N2 | "Akses Role Admin" hanya menyembunyikan menu; admin yang dibatasi tetap bisa membaca data DAD | Medium | Diperbaiki (proxy + RLS) |
| 2 | File tertinggal saat pendaftaran gagal | Medium | Diperbaiki; sisa risiko untuk pendaftaran yang ditinggalkan (§11) |
| 4 | Akun baru bisa tersimpan tanpa role, API tetap bilang sukses | Medium | Diperbaiki |
| 5 | Login guard tanpa test | Medium | Diperbaiki (12 test) |
| A2 | Ekspor CSV bisa menjalankan formula Excel (CSV injection) | Medium | Diperbaiki |
| A3 | Aspirasi tanpa batas panjang | Medium | Diperbaiki (DB + form); rate limit belum (§11) |
| 6 | Maintenance hanya overlay | Low | Didokumentasikan; DAD ditolak server saat maintenance |
| 9 | URL project Supabase hard-coded di RLS | Low | Selesai: baris baru menyimpan nama objek, insert lewat server |
| N4 | `pwmu_url` dari admin dirender sebagai `href` tanpa cek skema | Low | Diperbaiki (hanya http/https) |
| N5 | PATCH role ke profil yang tidak ada tetap "sukses" | Low | Diperbaiki |
| A4 | `created_at` aspirasi diambil dari jam browser | Low | Diperbaiki |
| A5 | Gambar berita/alumni/produk/pengurus tertinggal saat baris dihapus | Low (bukan data pribadi) | Belum diperbaiki |
| 7 | Data mock tidak terpakai (`src/app/lib/data.ts`) | Informational | Dihapus |
| 8 | Dua Supabase browser client tidak terpakai | Informational | Dihapus |
| 10 | Opsi cookie guard ditulis 4 kali | Informational | Dipusatkan (`GUARD_COOKIE_OPTIONS`) |
| N6 | IP klien dari `x-forwarded-for` | Informational | Aman di Vercel (header ditimpa platform); didokumentasikan |

## 2. Prioritas: investigasi role default `admin` (N1)

**Yang diperiksa di repo:**
- Definisi tabel `public.profiles`, trigger pembuat profil (`handle_new_user` atau sejenisnya), dan fungsi pengisi role: **tidak ada di repo sama sekali**. Tabel dibuat di luar migrasi.
- `default 'admin'` di `supabase/tests/rls/00_stub_supabase.sql` adalah tebakan untuk test lokal, **bukan** bukti dari produksi.
- `private.is_admin()` hanya membaca `profiles.role`. Jadi kalau trigger atau default produksi mengisi `admin` untuk setiap akun baru, siapa pun yang memanggil `supabase.auth.signUp()` dengan anon key publik langsung dianggap admin oleh RLS. Proxy dan `/api/auth/login` tidak bisa mencegahnya, karena penyerang memakai REST API Supabase langsung.
- Pendaftaran publik **aktif** (`disable_signup: false`, terkonfirmasi di audit sebelumnya).
- `/api/users` hanya bisa dipanggil superadmin (`requireSuperAdmin`), memakai service role, dan memvalidasi role terhadap `admin`/`superadmin`.

**Kesimpulan:** eskalasi hak akses **mungkin terjadi**. Belum terbukti terjadi, karena default dan trigger produksi belum terlihat.

**Mitigasi (tidak bergantung pada isi trigger produksi):** migrasi `20261228000000_profile_role_guard.sql`:
- menghapus default kolom `role` dan mengizinkan null;
- menambah trigger `guard_profile_role`: role hanya bisa diisi service role (`/api/users`) atau owner database (SQL Editor). Dari jalur lain, termasuk trigger pendaftaran yang dijalankan Supabase Auth, role baru dipaksa null.

Test lokal membuktikannya. Dengan trigger kasus terburuk yang mengisi `'admin'`:
- tanpa guard, akun hasil pendaftaran mendapat `role=admin` dan bisa membaca data DAD;
- dengan guard, role-nya `<null>` dan semua akses admin ditolak;
- jalur service role tetap bisa mengatur role.

**Yang harus Anda lakukan (berurutan):**
1. Jalankan `supabase/audit/03_role_escalation_check.sql` di SQL Editor (read-only), per blok, lalu simpan hasilnya.
2. **Bila blok 1 menunjukkan `column_default` berisi `admin`/`superadmin`, atau blok 3 menunjukkan trigger mengisi role dashboard**, ini temuan Critical yang terbukti. Hentikan pembukaan akses publik lebih lanjut, termasuk pembukaan pendaftaran DAD, lalu lakukan langkah 3 dan 4 secepatnya.
3. Matikan pendaftaran publik: Supabase dashboard → Authentication → Sign In / Providers → nonaktifkan *Allow new users to sign up*. Admin tetap bisa dibuat lewat `/api/users`, karena service role tidak terpengaruh pengaturan ini.
4. Jalankan migrasi `20261228000000_profile_role_guard.sql` **sebelum** men-deploy kode baru. Form aspirasi baru tidak lagi mengirim `created_at` dan bergantung pada `default now()` dari migrasi ini.
5. Tinjau setiap baris hasil blok 5 (akun ber-role dashboard yang mendaftar sendiri). **Jangan dihapus dulu**: simpan sebagai bukti, cek `system_logs` dan aktivitas akun, lalu putuskan bersama pengurus. Bila ada akun yang tidak dikenal, perlakukan sebagai insiden (§9).

## 3. File yang dibuat, diubah, dihapus

**Dibuat**
- `src/app/api/dad/register/route.ts`: pendaftaran DAD di server (prepare → signed upload → complete).
- `src/lib/dadRegistration.ts`: aturan validasi bersama form dan server (batas panjang, MIME, ukuran, nama objek aman).
- `tests/loginGuard.test.mjs`, `tests/dadRegistration.test.mjs`: unit test (Node test runner, tanpa dependency).
- `supabase/migrations/20261228000000_profile_role_guard.sql`
- `supabase/migrations/20261228000100_dad_server_registration.sql`
- `supabase/audit/03_role_escalation_check.sql`, `supabase/audit/04_dad_storage_exposure.sql` (read-only)
- `docs/security/SECURITY_REMEDIATION_2026-12-28.md` (dokumen ini)

**Diubah**
- `src/lib/loginGuard.ts`: `signToken`/`verifyToken` generik, `GUARD_COOKIE_OPTIONS`, rate limit per scope. Perilaku login tidak berubah.
- `src/app/api/auth/login/route.ts`: memakai `GUARD_COOKIE_OPTIONS` (opsi cookie identik).
- `src/app/api/users/route.ts`: POST memakai `upsert`, memeriksa role tersimpan, dan membatalkan akun Auth bila gagal. PATCH menolak profil yang tidak ada.
- `src/app/(public)/daftar-dad/page.tsx`, `Form.tsx`: submit lewat `/api/dad/register`, MIME diperiksa sesuai daftar server.
- `src/app/(admin)/dashboard/daftar-dad/page.tsx`: foto dan bukti bayar lewat signed URL (mendukung baris lama ber-URL penuh), file ikut dihapus saat pendaftar dihapus, sel CSV disanitasi.
- `src/app/(public)/aspirasi/page.tsx`: `maxLength`, `created_at` dari database.
- `src/app/(public)/berita/[id]/page.tsx`: `pwmu_url` hanya http/https.
- `src/proxy.ts`, `src/lib/webSettings.ts`: "Akses Role Admin" ditegakkan di server.
- `src/app/lib/data.ts`: tinggal `Page`, `NavItem`, `navItems`.
- `supabase/tests/rls/00_stub_supabase.sql`, `20_access_matrix.sql`: role login Supabase dan test baru.
- `package.json`: script `npm test`.
- Dokumen: `docs/technical/database-design.md`, `api-specification.md`, `development-deployment.md`, `architecture.md`, `docs/guide/03-panduan-superadmin.md`, `docs/security/rls-test-output.txt`.

**Dihapus**
- `src/lib/supabase/client.ts` dan `src/utils/supabase/client.ts` (folder `src/utils/` ikut hilang). Keduanya identik dan tidak diimpor di mana pun; sudah dicek termasuk string, dokumen, dan konfigurasi.

## 4. Perubahan database (belum diterapkan)

| Migrasi | Isi | Kapan dijalankan |
|---|---|---|
| `20261228000000_profile_role_guard.sql` | guard role `profiles`; hapus default role; batas panjang aspirasi; `aspirations.created_at default now()` **Wajib sebelum** deploy kode baru (form aspirasi baru bergantung pada default `created_at`). Aman bagi kode lama |
| `20261228000100_dad_server_registration.sql` | cabut insert anon `dad_registrations` & upload anon bucket DAD; unique `bukti_pembayaran_path`; `dad_photos` private; `private.can_manage_dad()` untuk data, storage, dan toggle DAD | **Setelah** kode `/api/dad/register` ter-deploy ke produksi |

Urutan wajib: migrasi A (`20261228000000`) → deploy kode → migrasi B (`20261228000100`). Bila A dijalankan setelah deploy, aspirasi yang masuk di antaranya tersimpan tanpa tanggal, atau ditolak bila kolomnya `NOT NULL`. Bila B dijalankan sebelum deploy, form DAD lama gagal.

Keduanya satu transaksi (gagal = tidak ada yang berubah), aman dijalankan berulang, dan tidak mengubah atau menghapus baris data.
Sebelum migrasi kedua, jalankan blok 5 di `supabase/audit/04_dad_storage_exposure.sql`. Bila ada duplikat, unique index akan gagal.

**Rollback:**
- Migrasi pertama: `drop trigger guard_profile_role on public.profiles;` (default lama perlu dibuat ulang manual dari hasil audit 03 blok 1).
- Migrasi kedua: jalankan ulang bagian policy dari `20261210000000_security_hardening.sql`. Cara ini membuka lagi insert dan upload anon, jadi hanya bila form lama dipulihkan.

## 5. Hasil RLS test

`bash supabase/tests/rls/run.sh`: container sementara `postgres:17-alpine`, dihapus otomatis.

| | Baseline (sebelum perubahan) | Sesudah |
|---|---|---|
| Setelah migrasi (AFTER) | 102 pass / 0 fail | **123 pass / 0 fail** |
| Baseline tidak aman yang disimulasikan (BEFORE) | 42 pass / 59 fail | 44 pass / 78 fail (test baru ikut gagal di baseline, sesuai harapan) |

**Test yang sengaja diubah harapannya**, karena perilakunya memang berubah: insert `dad_registrations` langsung dari anon dan upload anon ke `dad_payments`/`dad_photos` kini harus `denied`.

**Test baru (21), mencakup:**
- anon: tidak bisa membaca foto DAD; aspirasi lebih dari 2000 karakter, pesan kosong, atau nama lebih dari 100 karakter ditolak.
- pendaftaran dengan trigger kasus terburuk: role null; akun itu ditolak membaca DAD, membaca aspirasi, menerbitkan berita, atau menaikkan role-nya sendiri.
- service role: upsert profil dan ubah role tetap berhasil.
- admin yang dibatasi dari halaman DAD: ditolak membaca, menghapus, dan membuka bukti bayar DAD, serta membuka/menutup DAD; tetap bisa mengakses halaman lain. Superadmin tetap bisa.
- struktural: `dad_photos` private, trigger guard ada, `profiles.role` tanpa default, tidak ada grant INSERT anon/authenticated di `dad_registrations`.

Output lengkap: [rls-test-output.txt](rls-test-output.txt). Peran yang diuji: anon, akun tanpa role (`member`), akun tanpa profil, akun hasil pendaftaran, admin, admin nonaktif, admin yang dibatasi, superadmin, service role, dan percobaan mengubah data atau role akun lain.

## 6. Hasil pengujian aplikasi

| Pemeriksaan | Hasil |
|---|---|
| `npx tsc --noEmit` | lulus, 0 error |
| `npm run lint` (folder yang diubah) | 14 error, **semuanya sudah ada sebelumnya** (`no-explicit-any`, `set-state-in-effect`). 0 error baru; 1 error lama hilang |
| `npm run build` | lulus; route baru `ƒ /api/dad/register` |
| `npm test` | 20 pass / 0 fail |
| Endpoint `/api/dad/register` (server lokal, hanya jalur yang ditolak sebelum memanggil Supabase) | origin asing → 403; JSON rusak / langkah tak dikenal → 400; tiket palsu/tanpa tiket → 400; foto SVG, PDF sebagai foto, HTML sebagai bukti → 400; foto 10 MB + 1 byte → 400; field kosong → 400 dengan nama field; permintaan berlebih dari IP sama → 429 `Retry-After: 600` (diuji dengan batas lama 5; batas sekarang 60 `prepare` / 120 `complete` per 10 menit, diuji di unit test); IP lain tidak terpengaruh |
| Halaman `/`, `/daftar-dad`, `/aspirasi`, `/login`, `/berita`, `/kontak` | 200 |
| `/dashboard`, `/dashboard/daftar-dad` tanpa login | 307 → `/login` |
| Bundle browser `.next/static` (50 file) | nilai service role key: 0 temuan; nama `SUPABASE_SERVICE_ROLE_KEY`: 0; modul admin: 0 |

**Belum diuji (harus di preview/staging):**
- Alur pendaftaran lengkap yang berhasil: prepare → upload nyata → complete → baris tersimpan. Alur ini menulis ke Storage dan database, jadi tidak dijalankan ke produksi.
- Kegagalan upload/insert sungguhan dan pembersihan filenya.
- Halaman admin yang sudah login: signed URL foto, hapus pendaftar beserta file, ekspor CSV dan ZIP, ID card dari signed URL, redirect "Akses Role Admin".

Lakukan di Vercel Preview yang terhubung ke Supabase **staging/branch**, setelah kedua migrasi diterapkan di sana.

## 7. Supabase Auth

Akses dashboard Supabase tidak tersedia untuk pemeriksaan ini; tidak ada pengaturan yang diubah.
Fakta yang sudah terkonfirmasi di audit sebelumnya: pendaftaran publik **aktif**.
Checklist manual untuk pemilik project (Authentication → …):

- [ ] **Sign In / Providers**: matikan *Allow new users to sign up* (lihat §2).
- [ ] **Sign In / Providers → Email**: *Confirm email* aktif.
- [ ] Provider lain (Google, GitHub, magic link, anonymous sign-in) nonaktif bila tidak dipakai. *Anonymous sign-ins* harus mati.
- [ ] **Rate Limits**: catat batas sign-in, sign-up, email, dan token refresh. Pastikan tidak dinaikkan dari default.
- [ ] **Password**: panjang minimal ≥ 8 (sama dengan `/api/users`); aktifkan *Leaked password protection* bila paket mengizinkan.
- [ ] **Sessions**: pertimbangkan *time-box* / *inactivity timeout* untuk akun dashboard.
- [ ] **Attack Protection**: CAPTCHA (hCaptcha/Turnstile) bila pendaftaran publik masih harus aktif.
- [ ] **URL Configuration**: *Site URL* dan *Redirect URLs* hanya domain resmi.
- [ ] **Users**: tinjau hasil audit 03 blok 5.

## 8. Status audit Storage

| Bucket | Sebelum | Sesudah migrasi kedua |
|---|---|---|
| `dad_photos` | **publik**: URL bisa dibuka tanpa login oleh siapa pun yang memegangnya; upload anon | private; hanya `can_manage_dad()` yang bisa membaca (signed URL 1 jam) dan menghapus; upload hanya lewat tiket server |
| `dad_payments` | private (sejak migrasi 20261210); upload anon | sama; upload hanya lewat tiket server |
| bucket konten (`news_images` dll.) | publik, admin mengelola | sama. Rekomendasi: set `allowed_mime_types` gambar saja |

Status produksi belum diverifikasi. Jalankan `supabase/audit/04_dad_storage_exposure.sql` blok 1–2.

## 9. Pemeriksaan potensi paparan data pribadi

Klasifikasi: **K** = kerentanan ditemukan, **P** = potensi paparan, **B** = bukti akses tidak sah, **I** = indikasi insiden.
Tidak ada **B** atau **I** yang ditemukan, karena log dan data produksi tidak diperiksa. Keberadaan celah **tidak** berarti kebocoran sudah terjadi.

| # | Pertanyaan | Jawaban |
|---|---|---|
| 1 | Foto pendaftar dapat diakses publik? | **K/P (sampai migrasi kedua).** Bucket publik; siapa pun yang memegang URL bisa membuka foto tanpa login. Nama file baru berupa UUID (sulit ditebak); nama file lama mungkin memuat nama orang (audit 04 blok 4) |
| 2 | Bukti bayar tanpa autentikasi? | Tidak, bila migrasi 20261210 sudah diterapkan (bucket private + signed URL). Verifikasi dengan audit 04 blok 1 |
| 3 | URL file dapat ditebak? | Nama baru: tidak (UUID acak dari server). Nama lama: periksa audit 04 blok 4. Listing bucket oleh anon ditolak RLS (diuji) |
| 4 | Data pendaftar terbaca dengan anon key? | Tidak untuk anon (diuji). **P:** akun yang mendaftar sendiri bisa membaca semuanya bila role default/trigger produksi = admin (N1). Audit 03 blok 5 & 7 adalah cara mendeteksinya |
| 5 | Data pribadi di response API yang tidak semestinya? | Tidak ditemukan. `/api/dad/register` hanya mengembalikan `ok`/pesan error; `/api/users` hanya superadmin |
| 6 | Informasi sensitif di log aplikasi? | Log server hanya mencatat pesan error. Log login (`system_logs`) mencatat email dan IP, sesuai desain. Password tidak pernah dicatat |
| 7 | File gagal masih tertinggal? | **K (sebelum perbaikan):** ya, dan file pendaftar yang dihapus juga tertinggal. Sesudah perbaikan: dibersihkan, kecuali pendaftaran yang ditinggalkan di tengah jalan. Cek audit 04 blok 3 |
| 8 | Ekspor oleh role tidak berwenang? | Ekspor berjalan di browser dari data yang lolos RLS; tidak ada endpoint ekspor. **K (sebelum perbaikan):** admin yang dibatasi tetap bisa membaca data DAD (N2) |
| 9 | Data pribadi di metadata/URL/HTML publik? | Tidak ditemukan di halaman publik. JSON-LD hanya berisi berita/organisasi dan di-escape. ID card dibuat di browser tanpa unggahan baru |

**Bila audit 03 atau 04 menunjukkan akses tidak sah:**
- Jangan hapus akun, baris, file, atau log yang terkait. Simpan hasil query sebagai bukti.
- Nonaktifkan akun mencurigakan lewat dashboard (ban). Ban tidak menghapus apa pun.
- Matikan pendaftaran publik, lalu terapkan migrasi pertama.
- Laporkan ke ketua umum / BPH. Pertimbangkan kewajiban pemberitahuan ke pemilik data menurut UU PDP.
- Rotasi kunci (anon/service role) hanya dengan persetujuan pemilik project.

## 10. Area yang belum dapat diverifikasi

- Skema, default, constraint, trigger, fungsi, dan policy di **database produksi**. Gunakan audit 01, 03, dan 04.
- Pengaturan Supabase Auth (§7).
- Alur pendaftaran lengkap dan halaman admin setelah login (§6, "Belum diuji").
- Log akses Supabase (API/Storage) untuk mencari jejak akses tidak sah.
- Halaman admin yang hanya dibaca bagian tulis, hapus, upload, dan ekspornya: berita, ekowir, kepengurusan, agenda, alumni, bidang, organisasi. Semuanya menulis lewat RLS yang sudah diuji. Twibbon hanya berjalan di browser (tanpa Supabase).

## 11. Risiko yang tersisa

| Risiko | Tingkat | Catatan |
|---|---|---|
| N1 bila migrasi pertama belum diterapkan dan pendaftaran publik masih aktif | Critical (potensial) | §2 |
| Rate limit disimpan di memori per instance Vercel | Medium | Batas per IP: 60 `prepare` / 120 `complete` per 10 menit, longgar untuk Wi-Fi kampus (satu IP untuk banyak pendaftar). Batas nyata = batas × jumlah instance. Bucket tetap membatasi ukuran dan MIME. Upgrade: simpan hitungan di tabel DB/KV, atau tambah CAPTCHA |
| Aspirasi dapat di-spam lewat REST API (tanpa rate limit) | Medium | Panjang sudah dibatasi. Upgrade: pindah ke route server seperti DAD, atau CAPTCHA |
| File yatim dari pendaftaran yang ditinggalkan (prepare tanpa complete; signed upload URL berlaku ±2 jam) | Low | Cek berkala dengan audit 04 blok 3, hapus manual oleh superadmin |
| `system_logs.admin_name` diisi dari browser (KZN-15) | Low | Log aktivitas admin bisa dipalsukan oleh admin lain |
| Gambar konten tertinggal saat dihapus (A5) | Low | Bukan data pribadi |
| Header IP bisa dipalsukan bila tidak di-host di Vercel | Informational | Komentar `shortcut:` di `getClientIp` |
| CSP masih *Report-Only* | Low | Lihat SECURITY_REMEDIATION.md §5 langkah 6 |

## 12. Kesiapan pembukaan pendaftaran DAD

**Status: BELUM SIAP.** Pendaftaran baru boleh dibuka setelah semua langkah ini selesai, berurutan:

1. Audit 03 dijalankan dan ditinjau. Bila terbukti ada eskalasi, tangani dulu (§2, §9).
2. Pendaftaran publik Supabase dimatikan.
3. Migrasi `20261228000000_profile_role_guard.sql` diterapkan (**sebelum** deploy).
4. Kode ini di-commit dan di-deploy.
5. Audit 04 blok 5 kosong, lalu migrasi `20261228000100_dad_server_registration.sql` diterapkan.
6. Uji di preview/staging: satu pendaftaran lengkap (foto + PDF), pendaftaran saat DAD ditutup (harus ditolak), tampilan foto/bukti di dashboard, ID card, ekspor, dan hapus pendaftar beserta file.
7. Audit 04 blok 1–3 dijalankan ulang di produksi: kedua bucket private, tidak ada policy anon untuk DAD.

Urutan wajib: migrasi A (`20261228000000`) → deploy kode → migrasi B (`20261228000100`). Langkah 3 sebelum 4: form aspirasi baru butuh default `created_at`. Langkah 4 sebelum 5: tanpa kode baru, form DAD lama gagal karena izin insert/upload anon sudah dicabut.
