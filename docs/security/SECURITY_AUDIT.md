# Audit Keamanan — PK IMM Kaizen Web

**Tanggal:** 2026-12-10 · **Cakupan:** repository ini (branch `main` @ `6341f5d`) serta pengamatan read-only yang tidak mengganggu terhadap project Supabase produksi · **Status perbaikan:** lihat [SECURITY_REMEDIATION.md](SECURITY_REMEDIATION.md)

## 1. Ringkasan eksekutif

Website ini adalah aplikasi Next.js yang dashboard admin-nya hampir seluruhnya berjalan **di sisi client**: halaman dashboard memanggil Supabase langsung dari browser dengan anon key publik. Akibatnya, **Row Level Security (RLS) Postgres menjadi satu-satunya lapisan otorisasi yang sesungguhnya** untuk konten, data pribadi, dan pengaturan. Policy RLS **tidak ada di repository** dan tidak bisa diperiksa tanpa akses database, sehingga kekuatannya **MENUNGGU VERIFIKASI**.

Satu fakta konfigurasi membuat celah ini mendesak. **Pendaftaran akun publik aktif** di project Supabase produksi (`/auth/v1/settings` → `disable_signup: false`). Siapa pun yang punya alamat email bisa mendapatkan sesi `authenticated`. Jika ada policy yang memberi akses ke "authenticated users" (template dashboard Supabase memang begitu), orang asing bisa membaca data pribadi pendaftar DAD beserta bukti pembayarannya, serta mengubah berita, pengaturan, dan konten lain.

Masalah terkonfirmasi dengan risiko tertinggi:

1. **Next.js 16.3.5 memiliki banyak advisory kritis yang sudah dipublikasikan**, termasuk RCE tanpa autentikasi di Image Optimizer melalui file SVG. Optimizer diizinkan mengambil gambar dari storage publik Supabase, dan pengunjung anonim bisa mengunggah ke sana, sehingga rangkaian serangan ini masuk akal. *Diperbaiki (upgrade ke 16.5.1).*
2. **Otorisasi hanya ditegakkan di browser.** Role diambil dari `localStorage`, proxy hanya mengecek "sudah login", dan API login menganggap akun tanpa profil sebagai `admin`. *Diperbaiki (lapisan pertahanan berlapis). Migrasi RLS sudah ditulis dan diuji secara lokal, tetapi belum diterapkan.*
3. **Celah stored XSS di JSON-LD:** judul dan ringkasan berita dimasukkan ke `<script>` melalui `JSON.stringify` tanpa meng-escape `<`. *Diperbaiki.*
4. **Berita draft bisa diakses publik** lewat slug atau id numerik berurutan. *Diperbaiki.*
5. **Bukti pembayaran** diunggah ke bucket yang diperlakukan kode sebagai publik, dengan nama file yang mudah ditebak (`<timestamp>-<nama>`). *Diperbaiki di kode; bucket dijadikan privat oleh migrasi (menunggu diterapkan).*

Tidak ditemukan secret di riwayat git (83 commit) maupun di bundle client. `npm audit` melaporkan 12 kerentanan (2 kritis) sebelum perbaikan dan 0 sesudahnya.

## 2. Arsitektur (hasil penelusuran)

| Lapisan | Detail |
|---|---|
| Framework | Next.js **16.3.5 → 16.5.1**, App Router, React 19.2.8, TypeScript 5, npm (lockfile v3) |
| Rendering | Sebagian besar halaman publik `'use client'` dan meng-query Supabase dari browser. `/berita`, `/berita/[id]`, dan `sitemap.ts` dirender di server dengan anon key |
| Kode server | `src/proxy.ts` (Proxy Next 16, dulu disebut Middleware), Route Handler `src/app/api/auth/login` dan `src/app/api/users`. Tidak ada Server Action |
| Auth | Supabase Auth email + password melalui cookie `@supabase/ssr`. Role disimpan di `public.profiles.role` (`admin`, `superadmin`) |
| Data | 12 tabel: `profiles`, `news`, `agendas`, `pengurus`, `divisions`, `alumni`, `products`, `aspirations`, `dad_registrations`, `site_settings`, `organization_profile`, `system_logs` |
| Storage | 7 bucket: `alumni_photos`, `pengurus_photos`, `ekowir_images`, `organization-assets`, `news_images`, `dad_photos`, `dad_payments` |
| Key | Legacy JWT `anon` key (browser) dan legacy JWT `service_role` key (hanya server, dipakai `/api/users`) |
| Hosting | Vercel. Tidak ada `vercel.json` maupun workflow CI di repo. Pengaturan dashboard Vercel tidak diperiksa |

### Role dan aset sensitif

* **Pengunjung publik:** membaca konten; mengirim aspirasi dan pendaftaran DAD (nama, nomor HP, NIM, alamat, tanggal lahir, foto, bukti pembayaran).
* **admin:** mengelola konten, pendaftar DAD, dan aspirasi; membuka/menutup pendaftaran DAD.
* **superadmin:** semua hak admin ditambah profil organisasi, pengaturan web, dan akun pengguna (`/api/users`, memakai service role).
* **Data paling sensitif:** `dad_registrations` (data pribadi), objek di `dad_payments` (dokumen keuangan), `aspirations` (masukan yang mungkin sensitif), `profiles` (role).

## 3. Permukaan serangan

| Titik masuk | Auth | Dilindungi oleh |
|---|---|---|
| REST/Storage Supabase dengan anon key (semua tabel dan bucket) | tanpa login / akun daftar sendiri | **hanya RLS** |
| `POST /api/auth/login` | tanpa login | cek origin, rate limit in-memory, Supabase Auth |
| `GET/POST/PATCH/DELETE /api/users` | superadmin | cek sesi dan role di server, service role |
| Halaman `/dashboard/*` | sesi | proxy (kini dengan cek role); akses data lewat RLS |
| Optimizer `/_next/image` | tanpa login | `remotePatterns` → storage publik Supabase |
| `signUp` Supabase Auth | tanpa login | **aktif** (terkonfirmasi) |

## 4. Alat dan metode

| Alat | Versi | Kegunaan |
|---|---|---|
| Review kode manual | — | semua route, proxy, pemanggilan Supabase, dan titik render berisiko |
| `npm audit` | npm 11 / Node 24.19.0 | CVE pada dependensi |
| gitleaks (`ghcr.io/gitleaks/gitleaks:latest`, Docker) | diunduh 2026-12-10 | secret di 83 commit dan working tree |
| Semgrep (`semgrep/semgrep`, Docker, `--metrics=off`) | 1.188.0 | SAST: `p/javascript p/typescript p/react p/nextjs p/secrets p/owasp-top-ten` |
| `tsc`, ESLint, `next build` | versi repo | kualitas dan regresi |
| Postgres 17 di Docker + emulasi Supabase | — | pengujian policy RLS (lihat laporan pengujian) |
| Supabase `/auth/v1/settings` (endpoint publik, anon key) | — | **satu-satunya** pengamatan ke produksi; konfigurasi read-only, tanpa data pengguna |

Referensi: [Next.js data security guide](https://nextjs.org/docs/app/guides/data-security), [Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy), [Next.js JSON-LD guide](https://nextjs.org/docs/app/guides/json-ld), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Supabase API keys](https://supabase.com/docs/guides/api/api-keys), [OWASP Top 10](https://owasp.org/Top10/), [OWASP Cheat Sheets](https://github.com/OWASP/CheatSheetSeries), [OWASP ASVS](https://github.com/OWASP/ASVS).

## 5. Temuan

Tingkat keparahan: CRITICAL / HIGH / MEDIUM / LOW / INFO. K/I/A = dampak terhadap kerahasiaan, integritas, dan ketersediaan.

### KZN-01 — Versi Next.js rentan (banyak advisory kritis) · CRITICAL · KERENTANAN TERKONFIRMASI
* **Komponen:** `package.json` (`next@16.3.5`)
* **Bukti:** `npm audit` mencantumkan GHSA-2464-fhr4-w9xw (RCE tanpa autentikasi di Image Optimization lewat SVG), GHSA-7qx7-33qx-rqx2 (bypass penolakan SVG), GHSA-cjq9-62q9-8jv4 (SSRF di Image Optimization), GHSA-vcvr-r3jv-pc5j (RCE di `next/og` ImageResponse), dan 13 lainnya.
* **Skenario:** `images.remotePatterns` mengizinkan `…supabase.co/storage/v1/object/public/**`. Pengunjung anonim bisa mengunggah ke bucket publik `dad_photos`, dan tidak terlihat ada pembatasan MIME. Penyerang bisa mengunggah SVG berbahaya lalu meminta `/_next/image?url=<objek tersebut>`. Rangkaian ini masuk akal tetapi **tidak dieksploitasi**. `/opengraph-image` dirender statis, sehingga celah `next/og` lebih kecil peluangnya.
* **K/I/A:** Tinggi / Tinggi / Tinggi
* **Perbaikan:** upgrade ke 16.5.1 (selesai) dan pembatasan tipe MIME bucket (migrasi).

### KZN-02 — Otorisasi bergantung pada RLS yang belum terverifikasi, sementara pendaftaran publik aktif · CRITICAL (potensial) · MASALAH KONFIGURASI + POTENSI KERENTANAN
* **Komponen:** konfigurasi project Supabase; semua pemanggilan `supabase.from(...)` dari browser (mis. `src/app/(admin)/dashboard/daftar-dad/page.tsx:180`, `.../berita/page.tsx:335`, `.../pengaturan-web/page.tsx:169`)
* **Bukti:** `disable_signup: false` (terkonfirmasi). Tidak ada policy di repo; dokumen desain database versi sebelum audit (dulu `Database Design.md` §2) sendiri mencatat policy RLS "tidak ditemukan di repository". Halaman admin DAD memuat pesan "Akses ditolak oleh RLS Supabase. Tambahkan policy DELETE pada tabel", yang menunjukkan policy ditambahkan secara ad hoc.
* **Skenario:** penyerang memanggil `supabase.auth.signUp()` dengan anon key publik, mengonfirmasi email miliknya sendiri, lalu menjalankan `select * from dad_registrations` atau `update site_settings …` lewat REST API. Berhasil atau tidaknya bergantung pada policy yang aktif: **TIDAK DIVERIFIKASI** (pengujian di produksi dilarang oleh aturan).
* **K/I/A:** Tinggi / Tinggi / Sedang (mis. `web_settings.globalMaintenance = true` membuat situs tidak bisa diakses)
* **Perbaikan:** matikan pendaftaran publik (manual, tanpa dampak fitur), lalu terapkan migrasi RLS berbasis role (sudah ditulis dan diuji lokal).

### KZN-03 — Penegakan role hanya di client; profil kosong dianggap `admin` · HIGH · KERENTANAN TERKONFIRMASI (kode)
* **Komponen:** `src/app/(admin)/dashboard/layout.tsx:113-122` (role dari `localStorage`), `src/proxy.ts` (hanya cek autentikasi, dan **justru meloloskan akses** jika env var tidak ada), `src/app/api/auth/login/route.ts:227` (`profileData?.role || 'admin'`)
* **Skenario:** akun terautentikasi mana pun, termasuk yang mendaftar sendiri, bisa membuka semua halaman dashboard, dan siapa pun bisa mengisi `localStorage.userRole = 'superadmin'`. Kebocoran data kemudian bergantung pada RLS (KZN-02).
* **K/I/A:** Sedang / Sedang / Rendah · **Perbaikan:** selesai (cek role di proxy, login menolak akun tanpa role dashboard). RLS tetap menjadi kontrol utama.

### KZN-04 — Bukti pembayaran bisa diakses publik dengan nama mudah ditebak · HIGH · POTENSI KERENTANAN
* **Komponen:** `src/app/(public)/daftar-dad/page.tsx:229-241`, `src/app/(admin)/dashboard/daftar-dad/page.tsx:169-185`
* **Bukti:** nama objek berformat `${Date.now()}-${slugify(nama)}.ext`, dan halaman admin memakai `getPublicUrl('dad_payments', …)`. Ini menyiratkan bucket bersifat publik; status `public` yang sebenarnya **MENUNGGU VERIFIKASI** (query audit 9).
* **Skenario:** orang yang tahu nama pendaftar dan perkiraan waktu daftarnya bisa menebak URL bukti pembayaran. Dengan policy storage yang longgar, isi bucket juga bisa didaftar.
* **K/I/A:** Tinggi / Rendah / Rendah · **Perbaikan:** nama objek UUID acak dan signed URL (selesai); bucket privat tanpa SELECT/UPDATE/DELETE untuk anon (migrasi).

### KZN-05 — Celah stored XSS di JSON-LD · MEDIUM · KERENTANAN TERKONFIRMASI (kode)
* **Komponen:** `src/app/(public)/berita/[id]/page.tsx:278`, `src/app/(public)/berita/page.tsx:77`, `src/app/layout.tsx:161`
* **Bukti:** `dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}`, dengan `jsonLd` berisi judul dan ringkasan berita dari DB. `JSON.stringify` tidak meng-escape `</script>`. Semgrep tidak menandai ini.
* **Skenario:** judul berita `</script><script>…</script>` menjalankan script untuk setiap pengunjung artikel. Dibutuhkan akses tulis berita: admin, atau siapa saja jika KZN-02 terbukti.
* **K/I/A:** Sedang / Sedang / Rendah · **Perbaikan:** `serializeJsonLd()` meng-escape `<` menjadi `<`, sesuai panduan JSON-LD Next.js (selesai).

### KZN-06 — Berita draft bisa diakses publik · MEDIUM · KERENTANAN TERKONFIRMASI (kode)
* **Komponen:** `src/app/(public)/berita/[id]/page.tsx:56-72` meng-query berdasarkan `slug` atau `id` tanpa filter `status`. Id berupa bilangan bulat berurutan.
* **Skenario:** membuka `/berita/1`, `/berita/2`, dan seterusnya menampilkan draft yang belum terbit, kecuali RLS sudah menyembunyikannya (belum terverifikasi).
* **K/I/A:** Sedang / – / – · **Perbaikan:** `.eq('status','published')` (selesai) dan policy RLS yang sesuai (migrasi).

### KZN-07 — Mass assignment pada insert anonim · MEDIUM · POTENSI KERENTANAN
* **Komponen:** insert `aspirations` dan `dad_registrations` dari browser
* **Skenario:** penyerang membuat aspirasi dengan `status='resolved'` dan `admin_note` palsu. Ia juga bisa membuat pendaftaran DAD dengan `status='verified'` (memverifikasi diri tanpa membayar), atau `foto_url` yang mengarah ke server miliknya; ekspor ZIP admin lalu membuat browser admin melakukan `fetch()` ke URL itu. Isi policy belum terverifikasi.
* **K/I/A:** Rendah / Sedang / Rendah · **Perbaikan:** batasan `WITH CHECK` di migrasi.

### KZN-08 — Log audit login ditulis dengan client anon · MEDIUM · POTENSI KERENTANAN
* **Komponen:** `src/app/api/auth/login/route.ts:22-40`. Saat login gagal tidak ada sesi, sehingga insert hanya berhasil jika **anon boleh INSERT ke `system_logs`**.
* **Skenario:** jika boleh, siapa pun bisa memalsukan atau membanjiri log audit ("Super Admin menghapus …"), dan beranda dashboard menampilkan log terbaru. Jika tidak boleh, log login gagal ternyata tidak pernah tercatat.
* **Perbaikan:** log ditulis dengan client service role (selesai); migrasi mencabut hak INSERT anon.

### KZN-09 — Perlindungan brute-force login hanya per instance serverless · MEDIUM · TERKONFIRMASI (desain)
* **Komponen:** `src/lib/loginGuard.ts` (`Map` in-memory di `globalThis`). Di Vercel, tiap instance function punya memori sendiri, dan cookie penjaga dikendalikan penyerang (bisa dibuang). Perlindungan ini juga hanya mencakup `/api/auth/login`. Endpoint `/auth/v1/token` Supabase bisa diakses langsung dengan anon key, jadi penyerang bisa melewatinya sepenuhnya dan hanya dibatasi rate limit Auth bawaan Supabase.
* **Perbaikan:** **belum diubah** (butuh infrastruktur). Lihat rekomendasi: CAPTCHA Supabase Auth, penyimpanan rate limit bersama, MFA untuk admin.

### KZN-10 — Penulisan anonim tanpa pembatasan (spam / penyalahgunaan storage) · MEDIUM · MASALAH KONFIGURASI
* **Komponen:** form aspirasi, form DAD, upload storage anonim. Tidak ada CAPTCHA maupun rate limit di server.
* **Perbaikan:** sebagian. Migrasi menambahkan batas ukuran dan tipe MIME pada bucket; CAPTCHA masuk rekomendasi.

### KZN-11 — Secret HMAC penjaga login bisa jatuh ke nilai publik · LOW · TERKONFIRMASI
* **Komponen:** `src/lib/loginGuard.ts:42-48`. Urutan fallback-nya `LOGIN_GUARD_SECRET` → service-role key → **anon key (publik)** → string yang ditulis langsung di kode. Cookie palsu hanya bisa *memperpanjang* masa kunci, jadi dampaknya rendah.
* **Perbaikan:** fallback ke nilai publik dihapus dan diganti secret acak per instance (selesai).

### KZN-12 — Kekurangan pengamanan `/api/users` · LOW · TERKONFIRMASI
* **Komponen:** `src/app/api/users/route.ts`. Pesan error mentah dari Supabase dikirim ke client; tidak ada cek Origin (hanya dilindungi cookie SameSite=Lax); format `id` tidak divalidasi; superadmin bisa menurunkan role akunnya sendiri; minimal password 6 karakter di dokumen lama kini 8.
* **Perbaikan:** selesai.

### KZN-13 — Tidak ada CSP; `X-XSS-Protection: 1` yang usang; `X-Powered-By` terekspos · LOW · MASALAH KONFIGURASI
* **Komponen:** `next.config.ts` · **Perbaikan:** CSP dipasang dalam mode **Report-Only**, `X-XSS-Protection: 0` (OWASP), `poweredByHeader: false`, COOP, dan `no-store` untuk `/api/*` (selesai). Penegakan CSP menunggu masa pengamatan.

### KZN-14 — Tombol "nonaktifkan akun" tidak berfungsi · LOW · TERKONFIRMASI (fungsional, berdampak keamanan)
* **Komponen:** `src/app/(admin)/dashboard/users/page.tsx:141` memanggil `PATCH /api/users/status`, yang tidak ada (404). Superadmin bisa mengira akun sudah nonaktif padahal belum.
* **Perbaikan:** **selesai (2026-12-10).** `PATCH /api/users/status` mem-ban akun di Supabase Auth. UI juga diperbaiki: sebelumnya status kosong ditampilkan "Aktif" tetapi tombol mengirim "aktifkan". Migrasi `20261212000000_dashboard_role_respects_ban.sql` membuat RLS menolak akun yang di-ban.

### KZN-15 — Log aktivitas admin ditulis dari client dan bisa dipalsukan oleh admin · LOW · TERKONFIRMASI (desain)
* `admin_name` diambil dari `localStorage`, sehingga admin mana pun bisa menulis baris log sembarang. Rekomendasi: tulis log dari trigger DB memakai `auth.uid()`.

### KZN-16 — Dependensi dev/transitif yang rentan · LOW · TERKONFIRMASI
* cross-spawn (kritis, hanya Windows, saat build), sharp/libvips, source-map-js, zod, minimatch, typescript-eslint. **Perbaikan:** `npm audit fix` (selesai, tanpa breaking change).

### KZN-17 — API key legacy JWT · INFO
* Kedua key masih format legacy JWT (`role: anon` dan `service_role`). Supabase merekomendasikan publishable key dan secret key baru yang bisa dirotasi secara terpisah. Tidak mendesak; lihat rekomendasi.

### KZN-18 — Preview deployment kemungkinan memakai data produksi · INFO · TIDAK DIVERIFIKASI
* Host Supabase produksi ditulis langsung di `next.config.ts`, dan hanya ada satu set nama env var. Jika Preview di Vercel memakai nilai env yang sama, setiap branch preview memegang **service-role key** produksi. Periksa di Vercel → Settings → Environment Variables.

### False positive / bukan masalah
* **URL `javascript:` di `href={item.pwmuUrl}` dan sejenisnya:** React 19 memblokir URL `javascript:`, dan inputnya hanya dari admin. FALSE POSITIVE (risiko sisa rendah).
* **Enumerasi akun di login:** respons bersifat generik dan waktunya diberi jitter. Bukan masalah.
* **SQL injection:** semua query lewat supabase-js dan PostgREST yang memakai parameter; tidak ada SQL mentah atau RPC di aplikasi. Bukan masalah.
* **Secret di git:** gitleaks menemukan 0 kebocoran di riwayat. `.env.local` ada di gitignore dan tidak pernah di-commit. Service-role key tidak ada di `.next/static`.
* **Pemalsuan `X-Forwarded-For`:** di Vercel, header ini diisi platform dengan IP asli client. Bukan masalah di Vercel, tetapi jadi masalah jika di-hosting sendiri.

## 6. Ringkasan tingkat keparahan

| Tingkat | Jumlah | ID |
|---|---|---|
| CRITICAL | 2 | KZN-01 (terkonfirmasi), KZN-02 (potensial) |
| HIGH | 2 | KZN-03, KZN-04 |
| MEDIUM | 6 | KZN-05 … KZN-10 |
| LOW | 6 | KZN-11 … KZN-16 |
| INFO | 2 | KZN-17, KZN-18 |
