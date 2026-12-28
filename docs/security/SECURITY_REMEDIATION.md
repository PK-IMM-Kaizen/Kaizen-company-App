# Perbaikan Keamanan

> Lanjutan (28 Des 2026): [SECURITY_REMEDIATION_2026-12-28.md](SECURITY_REMEDIATION_2026-12-28.md). Pendaftaran DAD kini lewat server, sehingga catatan "file yatim" di §6 sudah ditangani di sana.

Semua perubahan masih **lokal dan belum di-commit**. Tidak ada yang di-deploy, dan tidak ada yang dijalankan ke database produksi. ID temuan mengacu ke [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

## 1. Perubahan yang diterapkan

| Temuan | Perubahan | File |
|---|---|---|
| KZN-01, KZN-16 | `next` dan `eslint-config-next` 16.3.5 → **16.5.1** (versi dikunci persis; stable terbaru, major yang sama), lalu `npm audit fix` (hanya update transitif tanpa breaking change) | `package.json`, `package-lock.json` |
| KZN-03 | Proxy sekarang (a) menolak akses jika env Supabase tidak ada, (b) mewajibkan `profiles.role` bernilai `admin`/`superadmin`, (c) mengalihkan non-superadmin dari `/dashboard/{organisasi,users,pengaturan-web}` | `src/proxy.ts`, `src/lib/roles.ts` (baru) |
| KZN-03 | API login tidak lagi menganggap profil kosong sebagai `admin`. Akun tanpa role dashboard di-logout dan menerima error generik "kredensial tidak valid" (dihitung sebagai percobaan gagal) | `src/app/api/auth/login/route.ts` |
| KZN-08 | Baris log audit login ditulis dengan client service role, sehingga anon tidak perlu hak INSERT di `system_logs` | `src/app/api/auth/login/route.ts`, `src/lib/supabase/admin.ts` (baru) |
| KZN-04 | Upload DAD memakai nama objek `crypto.randomUUID()`, bukan `<timestamp>-<nama>` | `src/app/(public)/daftar-dad/page.tsx` |
| KZN-04 | Halaman admin DAD memuat bukti pembayaran lewat **signed URL** (1 jam, dibuat sekaligus dengan `createSignedUrls`). Jika gagal, halaman kembali memakai URL publik lama, sehingga tetap berfungsi sebelum migrasi | `src/app/(admin)/dashboard/daftar-dad/page.tsx` |
| KZN-05 | Fungsi baru `serializeJsonLd()` meng-escape `<` di ketiga script JSON-LD | `src/lib/jsonLd.ts` (baru), `src/app/layout.tsx`, `src/app/(public)/berita/page.tsx`, `src/app/(public)/berita/[id]/page.tsx` |
| KZN-06 | Query detail artikel difilter `status = 'published'` | `src/app/(public)/berita/[id]/page.tsx` |
| KZN-11 | Secret HMAC cookie penjaga: fallback ke anon key dan string yang ditulis langsung di kode dihapus | `src/lib/loginGuard.ts` |
| KZN-12 | `/api/users`: cek Origin pada request yang mengubah data, validasi UUID, error generik ke client (detail dicatat di log server), password 8–72 karakter, tidak bisa menurunkan role akun sendiri, `no-store`, client admin bersama yang dibuat saat dibutuhkan | `src/app/api/users/route.ts` |
| KZN-14 | Endpoint baru `PATCH /api/users/status`: nonaktif = ban Supabase Auth (tidak bisa login, sesi ditolak proxy), aktif = cabut ban. Tidak bisa menonaktifkan diri sendiri. `GET /api/users` membaca status dari ban. UI: konfirmasi + perbaikan status terbalik. Migrasi RLS menolak akun yang di-ban | `src/app/api/users/status/route.ts` (baru), `src/lib/apiAuth.ts` (baru), `src/app/api/users/route.ts`, `src/app/(admin)/dashboard/users/page.tsx`, `supabase/migrations/20261212000000_dashboard_role_respects_ban.sql` |
| KZN-13 | `Content-Security-Policy-Report-Only`, `X-XSS-Protection: 0`, `Cross-Origin-Opener-Policy: same-origin`, `poweredByHeader: false`, `Cache-Control: no-store` untuk `/api/*` | `next.config.ts` |
| KZN-02, 04, 06, 07, 08, 10 | **Migrasi RLS + Storage** (sudah ditulis dan diuji lokal, **BELUM diterapkan**) | `supabase/migrations/20261210000000_security_hardening.sql` |
| — | Query inspeksi read-only untuk database live | `supabase/audit/01_inspect_current_security.sql` |
| — | Harness pengujian RLS lokal (Postgres di Docker) | `supabase/tests/rls/*` |

## 2. Rincian migrasi

Matriks akses dengan hak seminimal mungkin, disusun dari semua pemanggilan Supabase di `src/`:

| Tabel / bucket | anon | akun daftar sendiri | admin | superadmin |
|---|---|---|---|---|
| `news` | baca yang terbit | baca yang terbit | penuh | penuh |
| `agendas`, `pengurus`, `divisions`, `alumni`, `products` | baca | baca | penuh | penuh |
| `aspirations` | insert (`status='unread'`, tanpa catatan) | sama | baca/ubah/hapus | sama |
| `dad_registrations` | insert (pending, URL foto dari bucket sendiri, path bukti tanpa folder) | sama | baca/ubah/hapus | sama |
| `site_settings` | baca `is_dad_open`, `web_settings` | sama | + tulis `is_dad_open` | tulis semua |
| `organization_profile` | baca | baca | baca | tulis |
| `system_logs` | – | – | baca + tambah | baca + tambah |
| `profiles` | – | baca baris sendiri | baca baris sendiri | baca baris sendiri (semua lewat `/api/users`) |
| bucket aplikasi (objek) | – | – | penuh | penuh |
| `dad_photos`, `dad_payments` | hanya upload (nama tanpa folder) | hanya upload | penuh | penuh |

* Pengecekan role memakai `private.is_admin()` dan `private.is_superadmin()`. Keduanya `SECURITY DEFINER` dengan `search_path = ''`, berada di schema yang tidak diekspos PostgREST, dan dibungkus `(select …)` agar Postgres hanya mengevaluasinya sekali per statement.
* Migrasi **menghapus semua policy yang ada** di 12 tabel aplikasi, serta semua policy storage yang menyebut bucket aplikasi atau tidak dibatasi ke bucket mana pun. Policy yang khusus untuk bucket lain tetap dipertahankan. Policy permissive digabung dengan OR, jadi jika `using (true)` lama dibiarkan, aturan baru menjadi tidak berarti.
* `dad_payments` dijadikan **privat** (5 MB; gambar dan PDF). `dad_photos` diberi batas 10 MB (gambar). Batas ini sama dengan validasi di sisi client.
* Hak `INSERT/UPDATE/DELETE` pada `profiles` dan `UPDATE/DELETE` pada `system_logs` dicabut dari `anon`/`authenticated`. Service role yang dipakai `/api/users` tidak terpengaruh.
* Seluruh file berjalan dalam satu transaksi dan aman dijalankan berulang (sudah diuji dengan menerapkannya dua kali).

## 3. Dependensi

* Di-upgrade: `next` 16.5.1, `eslint-config-next` 16.5.1, ditambah perbaikan transitif dari `npm audit fix`.
* **Tidak ada dependensi baru.** Scanner dijalankan dari image Docker resmi dan tidak dipasang ke project. `npx tsx` dipakai sekali secara ad hoc untuk menguji serializer; tidak masuk `package.json`.
* Allowlist install-script npm memblokir postinstall `unrs-resolver` (resolver ESLint). Lint tetap berjalan tanpanya, dan blokir itu dibiarkan.

## 4. Repository dan alat yang dipakai

| Repository | Kegunaan | Penilaian | Dipasang? |
|---|---|---|---|
| [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | pemindaian secret | image resmi, MIT, sangat aktif | Tidak (dijalankan via Docker) |
| [semgrep/semgrep](https://github.com/semgrep/semgrep) | SAST | image resmi, engine LGPL-2.1 dengan rule dari registry; dijalankan dengan `--metrics=off` sehingga kode tidak diunggah | Tidak (dijalankan via Docker) |
| [OWASP/CheatSheetSeries](https://github.com/OWASP/CheatSheetSeries) | nilai header (X-XSS-Protection: 0), CSP, panduan otorisasi | CC-BY-SA, otoritatif | n/a (dokumen) |
| [OWASP/ASVS](https://github.com/OWASP/ASVS) | persyaratan V4 kontrol akses dan V3 sesi untuk review | CC-BY-SA | n/a |
| Dokumentasi [supabase/supabase](https://github.com/supabase/supabase) | pola RLS (`(select auth.uid())`, fungsi security definer di schema yang tidak diekspos), policy storage, signed URL | resmi | n/a |
| [zaproxy/zaproxy](https://github.com/zaproxy/zaproxy) | DAST | **tidak dijalankan**: butuh target staging, dan menjalankannya ke produksi dilarang | Tidak |
| Trivy | pemindaian container/IaC | **tidak dipakai**: repo tidak punya container atau IaC; dependensi sudah dicakup npm audit | Tidak |

## 5. Urutan rollout (wajib)

1. **Supabase dashboard → Authentication → Sign In / Providers → matikan "Allow new users to sign up".** Langkah ini butuh persetujuan Anda, tetapi tidak berdampak ke fitur: admin dibuat lewat `/api/users` dengan service role, yang mengabaikan pengaturan ini. Ini cara tercepat membendung KZN-02.
2. Jalankan `supabase/audit/01_inspect_current_security.sql` (read-only) dan **simpan hasilnya**. Periksa query 7: setiap admin asli harus ber-role `admin` atau `superadmin`, kalau tidak, pengecekan login baru akan mengunci mereka. Periksa query 8 untuk akun yang mendaftar sendiri, lalu tinjau atau hapus.
3. Deploy kode ini (preview dulu). Kode ini kompatibel dengan database saat ini.
4. Terapkan migrasi ke **branch Supabase atau project staging**, lalu coba semua halaman dashboard dan kedua form publik.
5. Terapkan migrasi ke produksi (SQL editor atau `supabase db push`) saat lalu lintas sepi, berurutan: `20261210…security_hardening`, `20261211…agenda_completed`, `20261212…dashboard_role_respects_ban`. Untuk rollback, buat ulang policy yang disimpan di langkah 2.
6. Setelah sekitar seminggu tanpa laporan CSP yang sah di console browser, ganti nama header menjadi `Content-Security-Policy`.

## 6. Perubahan perilaku yang perlu diantisipasi

* Akun tanpa baris profil, atau dengan role selain admin/superadmin, tidak bisa lagi login ke dashboard.
* Setelah bucket dijadikan privat, link bukti pembayaran di dashboard dan di ekspor CSV kedaluwarsa setelah 1 jam. Muat ulang halaman untuk memperbaruinya.
* Pendaftaran DAD yang gagal tidak bisa lagi menghapus file yang sudah sempat terunggah, karena anon tidak punya hak DELETE. File yatim bisa menumpuk; lihat rekomendasi.
* Setiap navigasi `/dashboard` kini menjalankan satu query kecil tambahan ke `profiles` di proxy.

## 7. Belum diperbaiki (lihat rekomendasi)

KZN-09 (rate limit bersama / CAPTCHA), KZN-10 (CAPTCHA di form publik), KZN-15 (log audit berbasis trigger), KZN-17 (API key baru), KZN-18 (pemisahan environment preview), dan penegakan CSP.
