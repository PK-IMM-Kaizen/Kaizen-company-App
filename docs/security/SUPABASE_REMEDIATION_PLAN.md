# Rencana Remediasi Supabase Produksi — 28 Desember 2026

Dokumen ini adalah tindak lanjut dari [audit read-only](SUPABASE_SECURITY_AUDIT.md). Kode remediasi sudah live di Vercel (§5.1). **Migrasi B dan migrasi-migrasi setelahnya belum dijalankan di produksi.** Setiap SQL ditinjau dan dijalankan manual di SQL Editor setelah Anda setujui.

## 1. Review Migrasi B (`20261228000100_dad_server_registration.sql`)

### 1.1 Kecocokan dengan kondisi produksi

| Bagian | Kondisi produksi | Hasil |
|---|---|---|
| `private.can_manage_dad()` | `site_settings.value` = `boolean`, baris `web_settings` tidak ada | Cocok. `to_jsonb()` menerima boolean. Baris `web_settings` yang tidak ada menghasilkan `'true'` (admin diizinkan), sama seperti perilaku aplikasi |
| Unique index `bukti_pembayaran_path` | 0 duplikat dari 42 baris | Akan berhasil |
| `drop policy if exists …` | Nama policy produksi sama persis dengan nama di migrasi | Policy lama terhapus |
| `revoke insert … from anon, authenticated` | Saat ini `anon` dan `authenticated` punya INSERT | Tercabut. `service_role` tetap punya, jadi `/api/dad/register` tetap berjalan |
| `update storage.buckets set public = false where id = 'dad_photos'` | `dad_photos.public = true` | Berubah ke private. Trigger proteksi bucket hanya aktif untuk kolom lifecycle, jadi update ini tidak terhalang |
| Daftar bucket di policy `app buckets: *` | Produksi tidak punya bucket `alumni_photos` | Tidak masalah, nama yang tidak ada hanya diabaikan |
| Transaksi | `begin … commit` | Kalau ada yang gagal, semuanya batal |

Run sebelumnya yang gagal dengan error `42883` sudah ter-rollback bersih. Tidak ada objek dari Migrasi B yang tertinggal di produksi.

### 1.2 Fail-closed `can_manage_dad()`

| Pemanggil | Hasil |
|---|---|
| `anon`, atau akun tanpa profil / `role` null / akun dibanned | `false`, karena `dashboard_role()` bernilai null dan `is_admin()`/`is_superadmin()` memakai `coalesce(…, false)` |
| `superadmin` | `true` |
| `admin`, dengan `web_settings` tidak ada / bukan objek / `adminPages` tidak memuat kunci DAD | `true`, mengikuti default aplikasi (semua halaman admin aktif) |
| `admin`, dengan `adminPages['/dashboard/daftar-dad'] = false` | `false` |

Satu-satunya jalur yang "terbuka secara default" adalah admin yang sah ketika pengaturan tidak ada. Ini disengaja dan sama dengan perilaku `isAdminPageBlocked()` di `src/proxy.ts`. Peran lain selalu ditolak.

`grant execute … to anon` tidak menambah akses. Semua policy yang memakai fungsi ini hanya berlaku untuk `to authenticated`, dan untuk `anon` fungsi ini selalu bernilai `false`.

### 1.3 Cakupan policy sesudah Migrasi B

- **`dad_registrations`**:
  - `anon` tidak punya policy apa pun dan grant INSERT-nya dicabut.
  - `authenticated` hanya bisa SELECT, UPDATE, dan DELETE bila `can_manage_dad()`.
  - Tidak ada policy INSERT untuk siapa pun kecuali `service_role` (yang melewati RLS).
- **`site_settings`**:
  - Baca publik tidak berubah.
  - Admin hanya bisa insert atau update baris `is_dad_open`, dan hanya bila `can_manage_dad()`.
  - Superadmin bisa mengubah semua baris.
- **Storage, bucket konten** (`pengurus_photos`, `news_images`, `ekowir_images`, `organization-assets`, `alumni_photos`): admin bisa read, upload, update, dan delete. Ini sama seperti sebelumnya.
- **Storage, bucket DAD** (`dad_photos`, `dad_payments`):
  - `can_manage_dad()` hanya mendapat read (untuk signed URL) dan delete. Sebelumnya admin juga bisa upload dan update.
  - `anon` tidak punya policy sama sekali.
  - Upload hanya lewat signed upload URL dari server.

Tidak ada policy yang menjadi lebih longgar. Semua perubahan mempersempit akses.

### 1.4 Policy `Allow public upload payment proof` (S7)

- Nama persisnya `Allow public upload payment proof`. Jenisnya INSERT di `storage.objects`, untuk role `public`, dengan `with check (bucket_id = 'nama_bucket_kamu')`.
- **Policy ini tidak tercakup di Migrasi B**, karena B hanya menghapus policy dengan nama yang memang ia kelola.
- Saya menyiapkan migrasi terpisah, `20261228000300_drop_template_storage_policy.sql`. Migrasi ini tidak bergantung pada migrasi lain, jadi boleh dijalankan kapan saja.

### 1.5 Dampak Migrasi B pada kode

| Bagian | Dampak |
|---|---|
| Form `/daftar-dad` versi lama (insert langsung dari browser) | **Gagal**, karena policy dan grant INSERT dicabut. Karena itu kode baru wajib di-deploy lebih dulu. Saat ini `is_dad_open = false`, jadi form tidak dipakai |
| `/api/dad/register` (kode baru) | Berjalan, karena memakai service role dan signed upload URL |
| Dashboard Pendaftar DAD (kode baru) | Foto dan bukti tampil lewat `createSignedUrls`. `foto_url` lama yang berupa URL publik diubah ke path oleh `storagePath()` |
| Dashboard Pendaftar DAD (kode lama) | **Foto tidak tampil**, karena kode lama memakai URL publik |
| Ekspor CSV | Kolom `foto_url` lama tetap berisi URL publik lama, yang menjadi 400 setelah bucket private. Ini kosmetik, tidak ada data yang hilang |
| Toggle "Buka/Tutup DAD" oleh admin | Tetap berjalan selama halaman DAD diizinkan untuk admin. Saat ini selalu diizinkan, lihat S4 |
| Halaman publik lain | Tidak terpengaruh. Tidak ada halaman publik yang memakai bucket DAD |

**Kesimpulan:** prasyarat "kode baru sudah ter-deploy" sudah terpenuhi (§5.1). Migrasi B siap dijalankan setelah perbaikan `to_jsonb` di-commit; langkahnya ada di §7. Belum diuji ulang: perubahan `to_jsonb` belum dijalankan di Postgres mana pun, karena Docker tidak diizinkan.

## 2. Draft migrasi lain (siap ditinjau)

| File | Temuan | Isi | Risiko | Dampak ke aplikasi |
|---|---|---|---|---|
| `20261228000200_harden_handle_new_user.sql` | S1, S6 | `handle_new_user` tidak lagi mengisi `role`; `set search_path = ''`; `revoke all … from public, anon, authenticated` | Rendah. Trigger `on_auth_user_created` tidak disentuh, dan hak EXECUTE fungsi trigger hanya diperiksa saat `CREATE TRIGGER`. Kalau ternyata pembuatan akun gagal, rollback dengan `grant execute on function public.handle_new_user() to public` | Tidak ada. `/api/users` sudah memakai upsert role. Kolom `profiles.superadmin` tetap terisi default `'admin'` (S10) |
| `20261228000300_drop_template_storage_policy.sql` | S7 | `drop policy if exists "Allow public upload payment proof" on storage.objects` | Hampir nol, bucket targetnya tidak ada | Tidak ada |
| `20261228000400_revoke_excess_table_grants.sql` | S9 | Cabut `truncate, trigger, references, maintain` dari `anon`/`authenticated` di semua tabel `public`, ditambah default privileges role `postgres` | Rendah. PostgREST tidak memakai hak ini. Tabel baru yang dibuat role selain `postgres` tidak tercakup | Tidak ada |
| `20261228000500_site_settings_jsonb.sql` | S4 | `site_settings.value` boolean → jsonb (`to_jsonb`), hanya bila kolom masih boolean | Rendah, tabel 1 baris. Pengaturan Web mulai berlaku (§3.2) | Pengaturan Web bisa disimpan lagi |

Keempatnya aman dijalankan berulang dan tidak menghapus baris data. Rollback yang sudah diuji ada di `supabase/rollback/<versi>_down.sql`.

**Uji lokal 29 Des 2026: 58 pass / 0 fail** (`bash supabase/tests/post_b/run.sh`, Docker `--network none`).

- **Keadaan awal = produksi sekarang.** Fixture Migrasi B, lalu `handle_new_user` versi produksi, trigger `on_auth_user_created`, default privileges Supabase, Migrasi A, dan B.
- **Pra-migrasi.** Uji mencatat temuannya memang nyata (6 uji). Contohnya: anon boleh EXECUTE `handle_new_user`, anon punya TRUNCATE, dan Simpan Pengaturan Web gagal dengan `22P02`.
- **Sesudah migrasi.** Keempat migrasi dijalankan dua kali. Yang diuji:
  - Sign-up lewat `supabase_auth_admin` tetap membuat profil dengan `role null`.
  - `/api/users` (service_role) tetap bisa mengisi role `admin` dan `superadmin`.
  - RPC `handle_new_user` oleh anon ditolak (`42501`).
  - Upload konten admin tetap jalan.
  - Grant SELECT/INSERT/UPDATE/DELETE tetap 56.
  - TRUNCATE oleh anon ditolak.
  - Aspirasi anon, ubah status, hapus, dan insert service_role tetap jalan.
  - Superadmin menyimpan `web_settings` dan `is_dad_open` dalam satu upsert.
  - Admin tidak bisa menulis `web_settings`.
  - Ditambah 13 uji `can_manage_dad` varian jsonb.
- **Rollback 0500 → 0200.** Keadaannya identik dengan sebelum migrasi: policy, bucket, grant, index, fungsi, trigger, tipe kolom, baris, dan default privileges. Rollback 0500 menyalin `web_settings` ke `private.site_settings_rollback_backup` (tidak terbaca anon) sebelum menghapusnya dari tabel, jadi tidak ada data hilang.
- **Regresi.** `supabase/tests/migration_b/run.sh` 152/0, dan `supabase/tests/rls/run.sh` AFTER 123/0 (memuat semua migrasi termasuk `…0500`).
- **Batas.** Ini Postgres polos, bukan Supabase. PostgREST, Auth API, dan Storage API tidak ikut diuji. Staging tidak tersedia.

## 3. S4 — `site_settings.value` (migrasi `…0500` siap, belum dijalankan)

### 3.1 Semua pemakaian

| Tempat | Key | Operasi | Kompatibel dengan `jsonb`? |
|---|---|---|---|
| `src/app/api/dad/register/route.ts:61` | `is_dad_open`, `web_settings` | baca: `open === true \|\| open === 'true'`, `mergeWebSettings()` | Ya, karena `jsonb true` sampai ke JS sebagai `true` |
| `src/app/(public)/daftar-dad/page.tsx:74` | `is_dad_open` | baca `=== true \|\| === 'true'` | Ya |
| `src/app/(admin)/dashboard/daftar-dad/page.tsx:123,166` | `is_dad_open` | baca `setIsRegistrationOpen(data.value)`; `upsert` boolean | Ya |
| `src/app/(admin)/dashboard/pengaturan-web/page.tsx:107,169` | keduanya | baca `Boolean(...)`, `mergeWebSettings()`; **`upsert` objek `web_settings`** | Ya. Hari ini upsert ini **gagal** karena kolomnya boolean |
| `src/app/(admin)/dashboard/layout.tsx:142`, `src/components/common/MaintenanceGuard.tsx:34`, `src/proxy.ts:75` | `web_settings` | baca, lalu `mergeWebSettings()` (non-objek berarti default) | Ya |
| DB `private.can_manage_dad()` (Migrasi B) | `web_settings` | `to_jsonb(value)` | Ya, untuk kedua tipe |
| DB policy `site_settings: *` | — | hanya kolom `key` | Ya |

**Fakta tambahan.** Tombol "Simpan" di Pengaturan Web mengirim **dua baris dalam satu upsert**, yaitu `web_settings` (objek) dan `is_dad_open`. Karena objek ditolak oleh kolom boolean, request ini gagal seluruhnya: toggle DAD di halaman Pengaturan Web juga tidak tersimpan. Toggle di halaman Pendaftar DAD tetap berjalan karena hanya mengirim boolean. Kesimpulan ini dari analisis kode dan tipe kolom. Saya belum mengujinya di produksi.

### 3.2 Rencana kompatibilitas

SQL: `supabase/migrations/20261228000500_site_settings_jsonb.sql`. Versi di file itu idempoten, dan hanya mengubah kolom bila masih boolean. **Jangan jalankan sebelum disetujui.** Migrasi B sudah diterapkan.

- **Data:** `false` menjadi `jsonb false`. Tidak ada data yang hilang. Saat ini hanya ada 1 baris.
- **Lock:** `ACCESS EXCLUSIVE` sesaat pada tabel 1 baris. Request yang membaca pengaturan bisa tertunda beberapa milidetik.
- **Dampak:** Pengaturan Web mulai bisa disimpan. Maintenance, pengumuman, dan "Akses Role Admin" mulai **benar-benar berlaku**, termasuk `can_manage_dad()`. Kalau superadmin mematikan halaman DAD untuk admin, admin langsung kehilangan akses data DAD. Itu memang tujuannya, tetapi perlu diberitahukan ke admin.
- **Rollback:** `supabase/rollback/20261228000500_down.sql`. Baris non-boolean (`web_settings`) disalin ke `private.site_settings_rollback_backup` lalu dihapus dari tabel, karena objek tidak bisa dikonversi ke boolean. Tidak ada data hilang.
- **Uji dulu di staging:**
  1. Simpan Pengaturan Web, lalu muat ulang dan pastikan nilainya tetap.
  2. Aktifkan maintenance `/daftar-dad`, lalu pastikan `/api/dad/register` menolak.
  3. Matikan halaman DAD untuk admin, lalu pastikan admin dialihkan dari halaman itu dan tabelnya kosong.

## 4. Supabase Auth — panduan manual

Semua di Dashboard → **Authentication**. Saya tidak mengubah apa pun di sini.

| Pengaturan | Lokasi | Rekomendasi | Dampak ke pengguna |
|---|---|---|---|
| Allow new users to sign up | Sign In / Providers → User Signups | **Matikan** | Tidak ada yang bisa mendaftar sendiri lewat `/auth/v1/signup`. Akun admin baru tetap dibuat superadmin lewat Dashboard → Pengguna (`/api/users`, memakai service role, tidak terhalang). Login akun lama tidak terpengaruh |
| Allow anonymous sign-ins | Sign In / Providers | Pastikan **mati** | Tidak ada. Aplikasi tidak memakai login anonim |
| Confirm email | Sign In / Providers → Email | **Biarkan aktif** bila sign-up tetap dibuka. Bila sign-up dimatikan, pengaruhnya kecil | `/api/users` membuat akun dengan `email_confirm: true`, jadi admin baru tidak perlu konfirmasi |
| Leaked password protection | Sign In / Providers → Email → Password security (bisa jadi hanya tersedia di paket Pro) | **Aktifkan** | Password yang pernah bocor (HaveIBeenPwned) ditolak saat membuat atau mengganti password. Login dengan password lama tetap berjalan sampai password itu diganti |
| Minimum password length | sama | Minimal 8, dan sebaiknya disamakan dengan validasi `/api/users` | Hanya berlaku untuk password baru |
| Site URL / Redirect URLs | URL Configuration | Isi hanya domain produksi dan preview resmi | Tautan reset password ke domain lain akan ditolak |
| Rate limits | Rate Limits | Biarkan default | — |

**Nilai sekarang (28 Des 2026, `GET /auth/v1/settings`):**

- `disable_signup: false`
- `mailer_autoconfirm: false`
- `phone_autoconfirm: false`
- provider aktif: hanya `email`
- `saml_enabled: false`

Leaked password protection masih dilaporkan advisor. `src/` tidak pernah memanggil `signUp` atau `inviteUserByEmail`: semua akun dibuat lewat `admin.createUser` di `/api/users`. Artinya, mematikan sign-up tidak menghambat administrasi organisasi.

Setelah mengubah pengaturan, cek dari terminal tanpa login. Anon key memang publik, tetapi jangan tempel ke dokumen:
`curl -s "https://ujybcnivohugkynjatut.supabase.co/auth/v1/settings" -H "apikey: <anon key>"`. Hasilnya harus `"disable_signup": true`.

## 5. Status dan urutan penerapan

Status per 28 Desember 2026. "Selesai" hanya dipakai untuk hal yang sudah terbukti.

### 5.1 Sudah selesai

| Pekerjaan | Bukti |
|---|---|
| Kode remediasi di-commit dan di-push ke `main` (`d9940ce` … `230449c`) | Per 28 Des 2026: `HEAD` = `origin/main` = `9f84685`. `src/` tidak berubah sejak `230449c`; commit sesudahnya hanya migrasi, uji, dan dokumen |
| Kode remediasi live di produksi sejak 2026-12-28 12:20 UTC | GitHub Deployments `Production` → `230449c` dengan status `success` (Vercel). `GET https://www.imm-kaizen.org/api/dad/register` → 405 (route ada, hanya POST) |
| Migrasi `20261210000000_security_hardening.sql` diterapkan | Audit read-only §3 |
| Migrasi A `20261228000000_profile_role_guard.sql` diterapkan seluruhnya | Audit read-only §3 |
| Pre-flight Migrasi B (§7.3) lulus, 28 Des 2026 | MCP read-only: semua nilai sesuai, `is_dad_open = false`, tidak ada sisa B (index, policy, maupun fungsi). Data saat itu: 42 pendaftar, 86 foto, 69 bukti |
| Uji lokal Migrasi B: 152 pass / 0 fail | `supabase/tests/migration_b/run.sh` (fixture boolean dan jsonb, pra-B, gagal, pemulihan) |
| **Migrasi B `20261228000100` diterapkan** di produksi, 28 Des 2026 (SQL Editor, "Success"; jam eksekusi tidak tercatat) | §7.4 struktur via MCP read-only: `dad_photos` private, `can_manage_dad` ada, index bukti ada, INSERT anon/authenticated dicabut, service_role tetap, policy DAD dan `site_settings` memakai `can_manage_dad`, `dad buckets: public upload` hilang. HTTP: anon insert → 401 `42501`; anon upload DAD → 403 RLS; URL publik `dad_photos` → `Bucket not found`; `news_images` tetap publik; `prepare` saat DAD tutup → 403; origin asing → 403. Upload uji anon (A7b/A7c) ditolak; dicek tidak ada objek tersimpan. Tidak ada baris maupun file baru (42 / 86 / 69). `get_advisors(security)`: tidak ada temuan baru. Uji dashboard: lihat baris A8–A14 |
| Simulasi §7.4 lulus, 28 Des 2026 | SQL Editor (role `postgres`), tiap blok diakhiri `rollback`: anon `false` / `0`, admin sah `true` / `42`, akun tanpa role `false` / `0`. Setelahnya MCP read-only: data tetap 42 / 86 / 69, `is_dad_open = false` |
| Uji dashboard §7.6 A8–A13 (akun admin) lulus, 28 Des 2026 | Browser produksi: 42 peserta, 5 halaman, console bersih. Foto 42/42 lewat `/object/sign/dad_photos/` (200), 0 request `/object/public/dad_*`. Foto di modal Detail 3/3 termuat. Bukti 3/3 sampel lewat `/object/sign/dad_payments/` (200). ID card (2 sampel): template dan foto termuat di pratinjau; PNG valid 1020 × 1443 terunduh (isi gambar tidak dibuka). CSV, diperiksa dengan parser (bukan Excel): 42 baris × 11 kolom, UTF-8 BOM, 6 sel formula di-escape `'`, 0 yang lolos. ZIP (1 sampel): valid, berisi `data-detail.csv`, `ringkasan-detail.txt`, `bukti-pembayaran.jpeg`; teks toast tidak sempat terbaca. Setelah uji: 42 `pending`, 86 / 69, `is_dad_open = false`; file unduhan uji sudah dihapus |
| Uji dashboard §7.6 A14 (akun superadmin) lulus, 28 Des 2026 | 42 peserta, 5 halaman, console bersih. 42/42 foto `/object/sign/dad_photos/` (200), bukti 1 sampel `/object/sign/dad_payments/` (200), pratinjau ID card: template dan foto termuat, CSV 42 × 11 (6 sel di-escape, 0 lolos). Setelah uji: 42 `pending`, 86 / 69, `is_dad_open = false`; CSV uji sudah dihapus |

### 5.2 Commit

| Pekerjaan | Status |
|---|---|
| Perbaikan `to_jsonb()` di Migrasi B dan audit 04 blok 6 | **Selesai**: commit `5a9a8cd`, sudah di `origin/main` |
| Draft migrasi `…0200`, `…0300`, `…0400` | **Selesai**: commit `a032818` |
| Harness uji Migrasi B | **Selesai**: commit `ceb88ac`, `2eb5d85` |
| Dokumen audit dan rencana ini | **Selesai**: commit `3a39461`, `235b008` |

### 5.3 Menunggu persetujuan (belum dijalankan)

| # | Langkah | Prasyarat | Bisa dibatalkan? |
|---|---|---|---|
| 1 | Auth: matikan sign-up, aktifkan leaked password protection (§4) | — | Ya, dari dashboard |
| 2 | ~~Migrasi B `…0100` (§7)~~ **Selesai** (§5.1) | — | Ya, dengan SQL pemulihan §7.5 |
| 3 | Uji pasca-B (§6 dan §7.6) | Langkah 2 | — |
|   | Kelompok A §7.6 **selesai** (§5.1). Kelompok B §7.6 (mengubah data) **belum dijalankan** | Keputusan Anda | — |
| 4 | Migrasi `…0300` (S7), uji lokal lulus (§2) | — (boleh sebelum atau sesudah B) | Ya, `supabase/rollback/20261228000300_down.sql` (tidak disarankan) |
| 5 | Migrasi `…0200` (S1, S6), uji lokal lulus (§2) | Langkah 1 | Ya, `supabase/rollback/20261228000200_down.sql` (diuji) |
| 6 | Migrasi `…0400` (S9), uji lokal lulus (§2) | — | Ya, `supabase/rollback/20261228000400_down.sql` (diuji) |
| 7 | S4: migrasi `…0500`, uji lokal lulus (§2). Staging tidak tersedia, jadi uji staging §3.2 diganti uji pasca-deploy di produksi | Langkah 2, admin sudah diberi tahu | Ya, `supabase/rollback/20261228000500_down.sql`, `web_settings` dibackup |
| 8 | Bersihkan file DAD tanpa rujukan (S5): [DAD_ORPHAN_RECONCILIATION.md](DAD_ORPHAN_RECONCILIATION.md) | Keputusan panitia §4 dokumen itu | **Tidak bisa dibatalkan** |
| 8a | V1: rename objek lama ke UUID: [DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md) | Langkah 8 | Ya sampai `cleanup` (mode `rollback`). `cleanup` tidak bisa dibatalkan |
| 9 | Jalankan ulang audit read-only | Semua langkah di atas | — |

Setelah Migrasi B diterapkan, **jangan rollback Vercel ke deploy sebelum `e56d5e3`**. Form DAD lama melakukan insert langsung dari browser, dan setelah B insert itu ditolak.

Jalankan setiap migrasi per file. Jangan menempel beberapa file sekaligus ke SQL Editor.

### 5.4 Temuan dari verifikasi pasca-B

**Masih terbuka:**

| # | Temuan | Dampak | Perbaikan |
|---|---|---|---|
| V1 | Nama objek Storage lama memuat nama pendaftar (pola `<timestamp>-<nama>.<ext>`, semua 155 file DAD lama) | Nama pendaftar terlihat di path signed URL, log Network, dan log server. Akses ke file tetap butuh token | Rename objek ke UUID dan perbarui path di `dad_registrations`. Operasi tulis produksi: perlu rencana dan persetujuan terpisah |

**V2: selesai.** Temuannya: ekspor CSV (kolom `URL Bukti Pembayaran`) dan `ringkasan-detail.txt` di ZIP memuat signed URL beserta token, sehingga pemegang file bisa membuka bukti pembayaran selama 60 menit.

| Aspek | Status | Bukti |
|---|---|---|
| Implementasi | **Selesai** | Commit `64de9ce` (perbaikan: `src/lib/dadExport.ts`, `page.tsx`, tes) dan `d9b1ef0` (tes tambahan), keduanya di `origin/main`. Path bukti di file ekspor diambil dari kolom `bukti_pembayaran_path`, ditulis sebagai `dad_payments/<nama-objek>`. Judul kolom CSV dan jumlah kolom (11) tidak berubah |
| Uji otomatis (`HEAD` = `d9b1ef0`) | **Lulus** | `npm test` 26 pass / 0 fail; `tsc --noEmit` exit 0; `npm run build` berhasil; ESLint `dadExport.ts` dan `dadExport.test.mjs` bersih; 16 masalah ESLint lama di `page.tsx` tidak bertambah |
| Verifikasi produksi | **Lulus** | Dijalankan 28 Des 2026 pada deploy `64de9ce`, lewat sesi dashboard yang sudah login (peran akunnya tidak dicek ulang). CSV (42 × 11) dan seluruh byte ZIP tidak memuat `/object/sign/` maupun `token=`. Kolom bukti berisi `dad_payments/<obj>`. File bukti di ZIP berupa JPEG asli. Foto dan bukti di dashboard tetap lewat `/object/sign/` (200), TTL 3600 detik. Data tidak berubah. Deploy `d9b1ef0` juga `success`, dan selisihnya dengan `64de9ce` hanya `tests/dadExport.test.mjs` |

### 5.5 Master checklist (28 Des 2026)

Status yang dipakai:

- **COMPLETED:** sudah diterapkan dan terbukti di produksi.
- **READY FOR PRODUCTION APPROVAL:** sudah diuji lokal; tinggal persetujuan.
- **BLOCKED:** menunggu keputusan atau sarana yang belum ada.

| Temuan | Status | Artefak | Bukti | Yang tersisa |
|---|---|---|---|---|
| Migrasi A, B | COMPLETED | `…0000`, `…0100` | §5.1 | — |
| V2: signed URL di ekspor | COMPLETED | `64de9ce`, `d9b1ef0` | §5.4 | — |
| S1/S6: `handle_new_user` | READY FOR PRODUCTION APPROVAL | `…0200`, rollback | §2: 13 uji, termasuk sign-up dan `/api/users` | Jalankan setelah Auth (langkah 1) |
| S7: policy template | READY FOR PRODUCTION APPROVAL | `…0300`, rollback | §2: 6 uji. Bucket `nama_bucket_kamu` tidak ada di produksi (MCP) | Jalankan |
| S9: grant berlebih | READY FOR PRODUCTION APPROVAL | `…0400`, rollback | §2: 11 uji; grant CRUD tidak berubah | Jalankan |
| S4: `site_settings` jsonb | READY FOR PRODUCTION APPROVAL | `…0500`, rollback | §2: 6 uji + 13 uji jsonb. Di produksi Simpan Pengaturan Web masih gagal | Beri tahu admin, jalankan, lalu uji §3.2 di produksi |
| Auth: sign-up dan leaked password | READY FOR PRODUCTION APPROVAL | §4 | `disable_signup: false` di produksi. Kode tidak memakai sign-up | Ubah di Dashboard. Leaked password mungkin butuh paket Pro (**Pending Decision**) |
| S5: 71 file tanpa rujukan | BLOCKED (keputusan panitia) | DAD_ORPHAN_RECONCILIATION.md | 4 kelas, angka diverifikasi MCP | Keputusan §4 dokumen itu |
| V1: nama objek berisi nama | READY FOR PRODUCTION APPROVAL, setelah S5 | `scripts/dad-rename-objects.mjs`, DAD_STORAGE_RENAME_V1.md | `tests/dadRename.test.mjs` 7/0, tes mutasi 2/2, `supabase/tests/storage_v1/run.sh` 15/15 ke Storage API lokal | Jalankan setelah S5 |
| §7.6 kelompok B | Lihat §7.6 | — | — | — |
| Staging | BLOCKED (tidak ada) | — | `.env.local` hanya untuk project produksi; tidak ada `supabase/config.toml` | Opsional: Supabase branch atau project uji |

Paket eksekusi langkah demi langkah, dengan SQL verifikasi dan kriteria PASS/FAIL: [PRODUCTION_RUNBOOK_POST_B.md](PRODUCTION_RUNBOOK_POST_B.md).

Urutan yang disarankan:

1. Langkah 1 (Auth).
2. `…0300`, `…0400`, `…0200`, masing-masing satu file per Run.
3. `…0500`, setelah admin diberi tahu.
4. Uji §3.2 di produksi dan audit read-only.
5. Keputusan S5, lalu hapus file.
6. V1.
7. Audit akhir (langkah 9).

## 6. Checklist pengujian setelah deployment

**Setelah Migrasi B (langkah 4):**
- [ ] Buka DAD sementara di preview atau staging. Satu pendaftaran lengkap (foto + PDF) masuk, dan nama kedua file berbentuk UUID.
- [ ] DAD ditutup → `POST /api/dad/register` mengembalikan 403. Insert langsung lewat REST dengan anon key → ditolak (`42501`).
- [ ] Upload langsung ke `dad_photos` atau `dad_payments` dengan anon key → ditolak.
- [ ] URL publik lama `…/object/public/dad_photos/…` → 400, karena bucket sudah private.
- [ ] Dashboard Pendaftar DAD: foto lama dan baru tampil, bukti bayar terbuka, ID card terbentuk, ekspor CSV dan ZIP berjalan.
- [ ] Hapus pendaftar uji → baris dan kedua filenya hilang.
- [ ] Toggle Buka/Tutup DAD dari halaman Pendaftar DAD berjalan untuk admin dan superadmin.
- [ ] Upload gambar berita dan pengurus oleh admin tetap berjalan (policy `app buckets`).

**Setelah `…0200`:**
- [ ] Superadmin membuat akun admin baru lewat Dashboard → Pengguna. Akun bisa login dengan role yang benar.
- [ ] Security Advisor tidak lagi menampilkan lint 0011, 0028, dan 0029 untuk `handle_new_user`.

**Setelah `…0300` dan `…0400`:**
- [ ] Halaman publik (berita, pengurus, agenda, aspirasi) tetap tampil. Kirim aspirasi tetap berhasil.
- [ ] Policy `Allow public upload payment proof` tidak ada lagi di `pg_policies`.

**Setelah S4:**
- [ ] Checklist §3.2.

**Penutup:**
- [ ] Jalankan ulang audit read-only lewat MCP dan bandingkan dengan `SUPABASE_SECURITY_AUDIT.md`.

## 7. Paket eksekusi Migrasi B

Semua blok di bagian ini dijalankan di SQL Editor (role `postgres`). Blok pemeriksaan hanya `SELECT`, atau dibungkus `begin … rollback`.

### 7.1 SQL final

Jalankan **isi lengkap** `supabase/migrations/20261228000100_dad_server_registration.sql` dari commit `5a9a8cd` (atau commit yang lebih baru), dalam satu kali run. Salin isinya dari GitHub (`main`) atau dari repo lokal yang sudah sinkron. Isi file tidak disalin ulang ke dokumen ini supaya tidak ada dua versi yang bisa berbeda.

Untuk memastikan file yang Anda salin sama persis dengan yang ada di commit: `git rev-parse --short=12 HEAD:supabase/migrations/20261228000100_dad_server_registration.sql` harus bernilai `c6ff082b2b46`. Ciri versi yang benar: `can_manage_dad()` berisi `jsonb_typeof(to_jsonb(s.value)) = 'object'`. **Jangan** jalankan versi yang masih berisi `s.value -> 'adminPages'`: itu versi lama yang gagal dengan error `42883`.

File ini membungkus semua perubahan dalam `begin … commit`. Kalau satu perintah gagal, seluruh migrasi batal.

### 7.2 Pre-flight checklist

- [ ] Perbaikan `to_jsonb` sudah ter-commit dan ter-push. File yang Anda salin berasal dari commit itu.
- [ ] Produksi memakai `230449c` atau commit yang lebih baru (§5.1).
- [ ] `is_dad_open = false`, sehingga tidak ada pendaftar yang sedang mengisi form.
- [ ] Hasil blok 7.3 sesuai dengan harapan di setiap baris.
- [ ] Hasil blok 7.3 sudah disimpan, misalnya sebagai screenshot, sebagai pembanding.
- [ ] Anda siap menjalankan §7.6 kelompok A sendiri sesudahnya, dengan akun admin dan superadmin yang sudah ada.

### 7.3 Pemeriksaan sebelum migrasi (read-only)

```sql
select
  (select count(*) from (select bukti_pembayaran_path from public.dad_registrations
     where bukti_pembayaran_path is not null group by 1 having count(*) > 1) d)      as dup_bukti,        -- harus 0
  (select data_type from information_schema.columns
     where table_schema = 'public' and table_name = 'site_settings' and column_name = 'value') as value_type, -- boolean
  (select public from storage.buckets where id = 'dad_photos')                        as dad_photos_public, -- true
  (select public from storage.buckets where id = 'dad_payments')                      as dad_payments_public, -- false
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'can_manage_dad')                    as can_manage_dad,   -- 0
  has_table_privilege('anon', 'public.dad_registrations', 'insert')                   as anon_insert,      -- true
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'dad_registrations')                 as dad_policies,     -- 4 policy, termasuk "public register"
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'storage' and tablename = 'objects')                          as storage_policies; -- 6 policy, termasuk "dad buckets: public upload" (5 bila …0300 sudah dijalankan)
```

Kalau ada nilai yang berbeda dari komentar, **hentikan** dan laporkan sebelum menjalankan migrasi.

### 7.4 Pemeriksaan sesudah migrasi

Struktur (read-only):

```sql
select
  (select public from storage.buckets where id = 'dad_photos')                        as dad_photos_public, -- false
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'can_manage_dad')                    as can_manage_dad,   -- 1
  (select count(*) from pg_indexes where indexname = 'dad_registrations_bukti_path_key') as bukti_index,   -- 1
  has_table_privilege('anon', 'public.dad_registrations', 'insert')                   as anon_insert,      -- false
  has_table_privilege('authenticated', 'public.dad_registrations', 'insert')          as auth_insert,      -- false
  has_table_privilege('service_role', 'public.dad_registrations', 'insert')           as service_insert,   -- true
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'dad_registrations')                 as dad_policies,     -- admin read | admin update | admin delete
  (select count(*) from pg_policies where schemaname = 'storage'
     and policyname = 'dad buckets: public upload')                                   as public_upload,    -- 0
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'site_settings'
     and policyname in ('site_settings: insert', 'site_settings: update')
     and coalesce(with_check, '') like '%can_manage_dad%')                            as settings_policies; -- 2
```

Simulasi hak akses. Bloknya diakhiri `rollback`, jadi tidak ada yang tersimpan:

```sql
-- anon: harus false dan 0
begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select private.can_manage_dad() as anon_can, (select count(*) from public.dad_registrations) as anon_rows;
rollback;

-- admin sah: harus true dan jumlah baris = jumlah pendaftar
begin;
select set_config('request.jwt.claims',
  json_build_object('role', 'authenticated',
                    'sub', (select p.id from public.profiles p join auth.users u on u.id = p.id
                           where lower(p.role) = 'admin' and (u.banned_until is null or u.banned_until <= now())
                           order by p.id limit 1))::text, true);
set local role authenticated;
select private.can_manage_dad() as admin_can, (select count(*) from public.dad_registrations) as admin_rows;
rollback;

-- akun tanpa role (mis. hasil sign-up): harus false dan 0
begin;
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}', true);
set local role authenticated;
select private.can_manage_dad() as norole_can, (select count(*) from public.dad_registrations) as norole_rows;
rollback;
```

### 7.5 Pemulihan

- **Migrasi gagal di tengah:** tidak perlu tindakan apa pun. `begin … commit` membatalkan semuanya. Jalankan 7.3 lagi dan pastikan hasilnya masih sama dengan sebelum migrasi. Lalu laporkan pesan error-nya.
- **Migrasi berhasil, tetapi dashboard atau alur admin rusak:** jangan langsung kembali ke kondisi lama. Kondisi lama berarti foto publik dan insert anon terbuka lagi. Urutannya:
  1. Catat gejalanya.
  2. Pastikan DAD tetap tertutup.
  3. Perbaiki di kode atau di policy yang spesifik.
- **Kalau tetap harus kembali ke kondisi sebelum B,** jalankan blok ini. Ini **membuka kembali** insert anon dan membuat `dad_photos` publik, jadi pakai hanya bila benar-benar perlu. Policy-nya sama persis dengan yang tercatat di audit:

```sql
begin;
update storage.buckets set public = true where id = 'dad_photos';

drop policy if exists "dad buckets: admin read" on storage.objects;
drop policy if exists "dad buckets: admin delete" on storage.objects;
drop policy if exists "app buckets: admin read" on storage.objects;
drop policy if exists "app buckets: admin upload" on storage.objects;
drop policy if exists "app buckets: admin update" on storage.objects;
drop policy if exists "app buckets: admin delete" on storage.objects;

create policy "app buckets: admin read" on storage.objects for select to authenticated
  using (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "app buckets: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "app buckets: admin update" on storage.objects for update to authenticated
  using (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()))
  with check (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "app buckets: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "dad buckets: public upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = any (array['dad_photos','dad_payments']) and position('/' in name) = 0);

drop policy if exists "dad_registrations: admin read" on public.dad_registrations;
drop policy if exists "dad_registrations: admin update" on public.dad_registrations;
drop policy if exists "dad_registrations: admin delete" on public.dad_registrations;
create policy "dad_registrations: admin read" on public.dad_registrations for select to authenticated
  using ((select private.is_admin()));
create policy "dad_registrations: admin update" on public.dad_registrations for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "dad_registrations: admin delete" on public.dad_registrations for delete to authenticated
  using ((select private.is_admin()));
create policy "dad_registrations: public register" on public.dad_registrations for insert to anon, authenticated
  with check ((select private.is_admin()) or ((status is null or status = 'pending')
    and (foto_url is null or foto_url like 'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/%')
    and (bukti_pembayaran_path is null or bukti_pembayaran_path ~ '^[A-Za-z0-9._-]+$')));
grant insert on public.dad_registrations to anon, authenticated;

drop policy if exists "site_settings: insert" on public.site_settings;
drop policy if exists "site_settings: update" on public.site_settings;
create policy "site_settings: insert" on public.site_settings for insert to authenticated
  with check ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'));
create policy "site_settings: update" on public.site_settings for update to authenticated
  using ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'))
  with check ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'));
commit;
```

Bagian yang sengaja tidak dikembalikan, karena aman dibiarkan:
- index `dad_registrations_bukti_path_key`;
- fungsi `private.can_manage_dad()`, yang tidak dipakai lagi setelah rollback.

Kode yang sekarang live tetap berjalan dengan kondisi lama, karena memakai service role dan signed URL.

### 7.6 Checklist uji keamanan dan dashboard

Dijalankan sendiri setelah §7.4 lulus. Cukup memakai akun **admin** dan **superadmin** yang sudah ada; tidak perlu akun baru.

Baseline sebelum B diambil 28 Des 2026 lewat request baca-saja dan MCP read-only. Nilai "sekarang" di tabel adalah hasil baseline itu.

#### A. Aman, tanpa data baru

Uji ini hanya membaca, atau sengaja ditolak sebelum ada yang tersimpan.

Untuk perintah terminal, isi `K` dengan anon key dari `.env.local` tanpa menampilkannya: `K=$(grep -E '^NEXT_PUBLIC_SUPABASE_(ANON|PUBLISHABLE)[A-Z_]*KEY=' .env.local | head -1 | cut -d= -f2- | tr -d '"\r')`. Lalu isi `U=https://ujybcnivohugkynjatut.supabase.co`.

| # | Uji | Perintah / langkah | Sekarang (pra-B) | Harus setelah B |
|---|---|---|---|---|
| A1 | Anon membaca pendaftar | `curl -s "$U/rest/v1/dad_registrations?select=id&limit=1" -H "apikey: $K" -H "Authorization: Bearer $K"` | `[]` 200 | `[]` 200 |
| A2 | URL publik `dad_photos` (objek fiktif) | `curl -s "$U/storage/v1/object/public/dad_photos/00000000-0000-4000-8000-000000000000.jpg"` | `Object not found` (bucket publik) | **Berubah**: bucket tidak lagi melayani URL publik (`Bucket not found` / 400). Pesan tepatnya belum terverifikasi |
| A3 | URL publik `news_images` (regresi) | sama, ganti `dad_photos` menjadi `news_images` | `Object not found` | Tetap `Object not found` (bucket konten tetap publik) |
| A4 | Anon list `dad_photos` | `curl -s -X POST "$U/storage/v1/object/list/dad_photos" -H "apikey: $K" -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{"prefix":"","limit":1}'` | `[]` 200 | `[]` |
| A5 | API saat DAD tutup | `POST https://www.imm-kaizen.org/api/dad/register` dengan `step: prepare` dan data dummy yang valid, plus header `Origin: https://www.imm-kaizen.org` | 403 `Pendaftaran DAD sedang ditutup.` | 403 yang sama |
| A6 | API dengan origin asing | sama, `Origin: https://evil.example` | 403 `Permintaan tidak diizinkan.` | 403 yang sama |
| A7 | Anon insert langsung, dengan payload kosong `{}` | `curl -s -X POST "$U/rest/v1/dad_registrations" -H "apikey: $K" -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{}'` | **Jangan dijalankan sebelum B** | `42501 permission denied for table dad_registrations`. Payload `{}` juga melanggar NOT NULL, jadi tidak akan ada baris yang tersimpan meskipun B tidak berlaku |
| A8 | Dashboard → Pendaftar DAD (admin) | login admin, buka halaman | — | 42 baris tampil, tanpa error di konsol |
| A9 | Foto lama lewat signed URL | buka beberapa foto pendaftar | — | gambar tampil, URL berisi `/object/sign/dad_photos/` dan `token=` |
| A10 | Bukti bayar | buka bukti satu pendaftar | — | file terbuka lewat `/object/sign/dad_payments/` |
| A11 | ID card | tombol "Lihat ID Card" pada satu pendaftar | — | kartu terbentuk lengkap dengan foto |
| A12 | Ekspor CSV | unduh CSV, buka di Excel | — | 42 baris; isi yang diawali `= + - @` tampil sebagai teks (diberi `'`) |
| A13 | ZIP detail + bukti | unduh ZIP satu pendaftar | — | berisi `data-detail.csv` dan file bukti bayar |
| A14 | Superadmin | ulangi A8–A10 dengan akun superadmin | — | sama dengan admin |
| A15 | Advisor | `get_advisors(security)` lewat MCP read-only | lint `handle_new_user` dan leaked password | tidak ada temuan baru |
| A16 | Struktur akhir | §7.4 lewat MCP read-only | — | semua nilai sesuai komentar |

Data yang dibuka di A8–A13 adalah data pribadi pendaftar. Lakukan di perangkat sendiri, dan hapus file CSV/ZIP sesudahnya.

#### B. Mengubah data produksi (perlu keputusan Anda)

| # | Uji | Efek | Saran |
|---|---|---|---|
| B1 | Toggle Buka/Tutup DAD | Membuka pendaftaran untuk publik selama toggle aktif | Uji hanya bila siap menerima pendaftar sungguhan. Bila diuji, langsung tutup lagi dan cek `is_dad_open = false`. Hak aksesnya sudah terbukti di uji lokal (admin dan superadmin `1`, anon dan akun tanpa role `0`) |
| B2 | Ubah status pendaftar | Mengubah data pendaftar sungguhan | Lewati, atau ubah lalu kembalikan ke status semula pada satu baris. Uji lokal sudah PASS |
| B3 | Pendaftaran uji lengkap (foto + PDF) | Membuat satu baris dan dua file sungguhan | Hanya bila B1 disetujui. Gunakan nama yang jelas dummy, misalnya "UJI SISTEM – HAPUS". Periksa bahwa nama kedua file berbentuk UUID |
| B4 | Hapus pendaftar uji | Menghapus baris dan file dari B3 | Hanya untuk baris B3. Setelah itu cek bahwa baris hilang dan objek storage berkurang 2 |
| B5 | Regresi upload berita/pengurus | Menambah satu gambar | Unggah gambar dummy ke draft berita, lalu hapus. Atau lewati, karena policy `app buckets` sudah PASS di uji lokal |

Kalau kelompok B dilewati, pembuktian alur tulis bergantung pada uji lokal (152/0) dan pemeriksaan struktur §7.4. Tulis di laporan bahwa alur tulis belum diuji di produksi.

**Status 28 Des 2026:** kelompok A sudah dijalankan; hasil aktual ada di §5.1. **Kelompok B (B1–B5) belum dijalankan.** Alur tulis di produksi (toggle DAD, ubah status, pendaftaran baru, hapus, upload konten) belum diuji.

**Klasifikasi kelompok B.** Semua uji B mengubah data produksi; tidak ada yang bisa dijalankan read-only. Hak aksesnya sudah terbukti di uji lokal. Yang belum terbukti adalah jalur HTTP sungguhan: PostgREST, Storage API, dan route Next.js.

| # | Bukti keamanan yang sudah ada | Status | Alasan |
|---|---|---|---|
| B1 | Uji lokal `can_manage_dad` dan toggle per role (152/0, 57/0) | **Pengecualian, bukan syarat keamanan** | Membuka pendaftaran ke publik. Cukup diuji saat DAD memang akan dibuka: buka, cek, lalu putuskan |
| B2 | Uji lokal update status admin (`0400: admin ubah status pendaftar`) | **Pengecualian** | Mengubah data pendaftar sungguhan. Akan teruji sendiri saat panitia memverifikasi peserta pertama |
| B3 | Uji lokal insert service_role. Route `/api/dad/register` memeriksa origin dan status DAD (A5, A6 lulus) | **Ditunda ke pembukaan DAD berikutnya** | Butuh B1. Saat pembukaan nanti, satu pendaftaran uji dengan nama dummy membuktikan alur foto+bukti berbasis UUID |
| B4 | Uji lokal delete admin | **Ditunda bersama B3** | Hanya untuk baris dari B3 |
| B5 | Uji lokal `0300: admin tetap upload news_images/pengurus_photos` | **Pengecualian** | Akan teruji sendiri saat admin mengunggah konten berikutnya. Bila gagal, gejalanya langsung terlihat (toast error) dan rollback `…0300` tersedia |

Dengan pengecualian ini, klaim yang sah adalah: **hak akses tulis terbukti di Postgres lokal; jalur tulis HTTP di produksi belum diuji.**

### 7.7 Prosedur eksekusi produksi

Yang menjalankan: Anda, di Supabase Dashboard → SQL Editor (role `postgres`). Koneksi MCP Claude bersifat read-only dan tidak bisa menjalankan migrasi.

1. **Siapkan file.**
   - Di repo lokal: `git fetch && git status -sb`. Hasilnya harus `## main...origin/main`, tanpa ahead/behind.
   - Lalu `git rev-parse --short=12 origin/main:supabase/migrations/20261228000100_dad_server_registration.sql`. Hasilnya harus `c6ff082b2b46`.
   - Buka file itu dan pastikan memuat `jsonb_typeof(to_jsonb(s.value)) = 'object'`, serta tidak memuat `s.value -> 'adminPages'`.
2. **Pre-flight.** Jalankan blok §7.3 dan `select value from public.site_settings where key = 'is_dad_open'`. Bandingkan hasilnya dengan nilai di §7.3, dan pastikan `is_dad_open = false`. **Berhenti** kalau ada satu saja yang berbeda.
3. **Eksekusi.**
   - Buka tab query baru. Tempel **seluruh isi file**, dari baris komentar pertama sampai `commit;`.
   - Klik Run **satu kali**. Jangan memilih sebagian teks, karena SQL Editor hanya menjalankan teks yang terpilih.
   - Hasil yang diharapkan: `Success. No rows returned`. NOTICE `… does not exist, skipping` adalah hal normal.
4. **Kalau gagal:** catat pesan error lengkapnya. Transaksi sudah dibatalkan otomatis. Jalankan ulang §7.3: hasilnya harus identik dengan langkah 2. **Jangan menjalankan ulang** migrasi sebelum penyebabnya dipahami.
5. **Verifikasi.**
   - Jalankan blok struktur §7.4. Semua nilai harus sesuai komentar.
   - Jalankan ketiga blok simulasi §7.4, masing-masing satu kali run, dan setiap blok diakhiri `rollback`. Hasilnya harus anon `false/0`, admin `true/42`, dan akun tanpa role `false/0`. Ini aman: di produksi `postgres` sudah terbukti menjadi anggota `anon` dan `authenticated`.
6. **Uji fungsional.** §7.6 kelompok A. Kelompok B hanya sesuai keputusan Anda.
7. **Penghentian dan pemulihan.**
   - **Berhenti dan jangan lanjut** bila terjadi salah satu hal berikut:
     - §7.4 tidak sesuai;
     - dashboard tidak bisa memuat pendaftar;
     - signed URL gagal untuk semua foto;
     - A7 berhasil menyimpan baris.
   - Lalu kirim hasilnya untuk dianalisis.
   - Pemulihan penuh (§7.5) **membuka kembali** insert anon dan membuat `dad_photos` publik. Pakai hanya bila dashboard tidak bisa berjalan sama sekali dan tidak ada perbaikan cepat. Selama kondisi itu, DAD harus tetap tertutup.
   - Setelah B diterapkan, **jangan rollback deploy Vercel** ke versi sebelum `e56d5e3`.
8. **Catat hasil.** Tulis tanggal, jam (UTC), dan hasil §7.4 di §5.1 dokumen ini. Status migrasi baru boleh diubah menjadi "diterapkan" setelah §7.4 terverifikasi.

Bukti pendukung:
- Uji lokal `bash supabase/tests/migration_b/run.sh`: 152 pass / 0 fail, mencakup kondisi pra-B, B, varian jsonb, transaksi gagal, dan pemulihan §7.5.
- Pre-flight produksi via MCP read-only, 28 Des 2026: semua nilai §7.3 sesuai, `is_dad_open = false`, tidak ada sisa B.
- `postgres` punya `UPDATE` atas `storage.buckets`.
- `postgres` boleh membuat policy di `storage.objects`, sesuai dokumentasi Supabase "Postgres Roles" (`supautils.policy_grants`).
