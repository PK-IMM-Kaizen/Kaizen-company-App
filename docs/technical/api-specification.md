# Spesifikasi API — PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10 · Sumber: `src/app/api/**/route.ts`

## 1. Ringkasan

| Method | Path | Akses | Fungsi |
|---|---|---|---|
| `GET` | `/api/auth/login` | publik | status lockout login untuk client ini |
| `POST` | `/api/auth/login` | publik | login pengurus |
| `GET` | `/api/users` | superadmin | daftar akun |
| `POST` | `/api/users` | superadmin | buat akun |
| `PATCH` | `/api/users` | superadmin | ubah role dan/atau password |
| `DELETE` | `/api/users?id=<uuid>` | superadmin | hapus akun |
| `PATCH` | `/api/users/status` | superadmin | aktifkan / nonaktifkan akun |
| `POST` | `/api/revalidate/news` | admin, superadmin | segarkan cache halaman publik berita |
| `POST` | `/api/dad/register` | publik (rate limit) | pendaftaran DAD dua langkah (`prepare` → upload → `complete`) |

Semua respons berformat JSON dan diberi header `Cache-Control: no-store`.

Selain API ini, aplikasi memakai **Supabase REST/Storage API** langsung dari browser. Hak aksesnya diatur RLS; lihat [desain database §4](database-design.md#4-hak-akses-rls).

## 2. Konvensi umum

| Hal | Aturan |
|---|---|
| Autentikasi | Cookie sesi Supabase (`sb-…`), diset saat login |
| Proteksi CSRF | Request yang mengubah data wajib same-origin (header `Origin`/`Referer` harus sama dengan `Host`), kalau tidak → `403` |
| Error | `{ "error": "<pesan generik>" }`; detail teknis hanya dicatat di log server |
| Body | `Content-Type: application/json` |

## 3. `/api/auth/login`

### 3.1 `GET` — status lockout
**200**
```json
{ "locked": false, "remainingSeconds": 0, "attemptsUsed": 1, "attemptsLeft": 2, "maxAttempts": 3 }
```

### 3.2 `POST` — login
**Request**
```json
{ "email": "admin@kaizen.id", "password": "********", "website": "" }
```
`website` adalah honeypot dan harus kosong.

**Aturan**
- Maks. 12 request/menit per IP → `429` + `Retry-After`.
- 3× gagal → dikunci 5 menit (per IP, email, dan cookie `kaizen_login_guard`).
- Email maks. 254 karakter dan harus valid; password maks. 256 karakter.
- Akun harus punya `profiles.role` `admin` atau `superadmin`, kalau tidak, sesi langsung di-logout dan dianggap gagal.
- Setiap hasil dicatat ke `system_logs`.

| Status | Body |
|---|---|
| `200` | `{ "success": true, "role": "admin" }` + cookie sesi |
| `400` | format tidak valid / honeypot terisi: `{ "error", "locked", "remainingSeconds", "attemptsLeft", "maxAttempts" }` |
| `401` | kredensial salah atau akun tanpa role dashboard (pesan sama) |
| `403` | bukan same-origin |
| `429` | rate limit atau lockout aktif |

## 4. `/api/users`

Semua method mewajibkan sesi valid dengan role `superadmin`:
- tanpa sesi → `401 {"error":"Unauthorized"}`
- bukan superadmin → `403 {"error":"Forbidden"}`
- method yang mengubah data dan bukan same-origin → `403`

### 4.1 `GET /api/users`
**200**
```json
{ "users": [ { "id": "uuid", "email": "admin@kaizen.id", "role": "admin", "is_active": true } ] }
```
Diurutkan berdasarkan email. `is_active` dihitung dari status ban di Supabase Auth (`banned_until`), bukan dari kolom `profiles.is_active`. `500` jika gagal memuat.

### 4.2 `POST /api/users` — buat akun
```json
{ "email": "bidang@kaizen.id", "password": "minimal8karakter", "role": "admin" }
```
| Validasi | Aturan |
|---|---|
| email | valid, maks. 254 karakter |
| password | 8–72 karakter |
| role | `admin` atau `superadmin` (default `admin`) |

Akun dibuat dengan email langsung terkonfirmasi. **200** `{ "success": true, "message": "Akun berhasil dibuat!" }` · **400** pesan validasi / "Gagal membuat akun. Pastikan email belum terdaftar."

### 4.3 `PATCH /api/users` — ubah akun
```json
{ "id": "uuid", "role": "superadmin", "password": "opsional-min-8" }
```
- `id` wajib berformat UUID.
- `role` opsional (`admin`/`superadmin`); superadmin tidak bisa menurunkan role akunnya sendiri.
- `password` opsional, 8–72 karakter.

**200** `{ "success": true, "message": "Data akun berhasil diperbarui!" }` · **400** validasi.

### 4.4 `DELETE /api/users?id=<uuid>`
- `id` wajib UUID; tidak bisa menghapus akun sendiri.

**200** `{ "success": true, "message": "Akun berhasil dihapus!" }` · **400** validasi/gagal.

### 4.5 `PATCH /api/users/status` — aktifkan / nonaktifkan akun
```json
{ "id": "uuid", "is_active": false }
```
- `id` wajib UUID; `is_active` wajib boolean.
- Tidak bisa menonaktifkan akun sendiri.
- Nonaktif = **ban** di Supabase Auth (`ban_duration: 876000h`, ±100 tahun); aktif = `ban_duration: none`. Nilai disalin ke `profiles.is_active` (jika kolom ada).
- Efek nonaktif: tidak bisa login; sesi berjalan ditolak proxy; RLS menolak semua akses admin (migrasi `20261212000000_dashboard_role_respects_ban.sql`).

**200** `{ "success": true, "is_active": false, "message": "Akun berhasil dinonaktifkan!" }` · **400** validasi/gagal · **401/403** seperti di atas.

### 4.6 `POST /api/revalidate/news` — segarkan halaman berita
Tanpa body. Dipanggil dashboard Berita setelah menyimpan atau menghapus berita. Menandai `/`, `/berita`, semua `/berita/[id]`, dan `/sitemap.xml` untuk dibuat ulang, sehingga perubahan langsung tampil (tanpa menunggu cache 5 menit). Wajib login sebagai admin/superadmin dan berasal dari origin yang sama.

**200** `{ "revalidated": true }` · **401/403** seperti di atas.

## 4.7 `POST /api/dad/register` — pendaftaran DAD

Tidak butuh login. Memakai service role di server; browser tidak pernah menulis tabel atau bucket DAD.
File diunggah langsung ke Storage karena foto (10 MB) + bukti (5 MB) melebihi batas body Vercel Function (4,5 MB).

1. `{ "step": "prepare", "values": { namaLengkap, nomorHp, tempatLahir, tanggalLahir (YYYY-MM-DD), nim, prodi, asal, alamatSekarang }, "foto": { type, size }, "bukti": { type, size } }`
   → `200 { ticket, foto: { path, token }, bukti: { path, token } }`. Tiket HMAC berlaku 30 menit.
2. Browser: `storage.from('dad_photos' | 'dad_payments').uploadToSignedUrl(path, token, file)`.
3. `{ "step": "complete", "ticket": "..." }` → `200 { ok: true }`. Server memeriksa kedua file (ada, MIME, ukuran) dan status pendaftaran, lalu menyimpan baris. Bila gagal, kedua file dari tiket ini dihapus. Pengiriman ulang tiket yang sama tidak membuat baris ganda.

| Kode | Arti |
|---|---|
| 400 | data/file tidak valid (`field` menyebut isian), tiket tidak sah/kedaluwarsa, file belum terunggah |
| 403 | origin asing, atau pendaftaran ditutup (`is_dad_open` false atau halaman `/daftar-dad` maintenance) |
| 429 | rate limit per IP: `prepare` 60×/10 menit, `complete` 120×/10 menit (`Retry-After`). Longgar karena pendaftar di Wi-Fi kampus berbagi satu IP. Nilai di `src/lib/dadRegistration.ts` |
| 500 | kesalahan server (detail hanya di log server) |

## 5. Endpoint yang dipanggil UI tetapi belum ada

Tidak ada. (`PATCH /api/users/status` sudah diimplementasikan, lihat §4.5.)

## 6. API Supabase yang dipakai langsung dari browser

| Operasi | Tabel/bucket | Pemanggil |
|---|---|---|
| SELECT | `news`, `agendas`, `pengurus`, `divisions`, `alumni`, `products`, `organization_profile`, `site_settings` | halaman publik |
| INSERT | `aspirations` | form publik |
| Upload (signed upload URL dari `/api/dad/register`) | `dad_photos`, `dad_payments` | form DAD |
| CRUD | semua tabel konten, `aspirations`, `dad_registrations`, `site_settings`, `system_logs` | dashboard (sesuai role) |
| Upload / signed URL | bucket aplikasi; `dad_photos` dan `dad_payments` hanya signed URL 1 jam + hapus | dashboard |

## 7. Halaman metadata
- `GET /sitemap.xml` — halaman statis + berita published (revalidate 1 jam).
- `GET /robots.txt`
- `GET /opengraph-image` — gambar OG statis.
