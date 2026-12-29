# Audit Akhir Remediasi Keamanan — 29 Desember 2026

Audit prioritas 4. Semua pemeriksaan **hanya membaca**: MCP `supabase-kaizen` read-only, `GET`/`POST` tanpa efek dengan anon key publik, dan header situs. Tidak ada perubahan data, database, Auth, RLS, Storage, atau konfigurasi. Tidak ada migrasi yang diulang. Backup dan objek kelas A tidak disentuh.

Audit ini tidak menyatakan situs 100% aman. Isinya hanya kondisi yang diperiksa pada 29 Des 2026, sekitar 08:45 UTC.

Sumber temuan: [SECURITY_AUDIT.md](SECURITY_AUDIT.md) (KZN-01…18), [SECURITY_REMEDIATION_2026-12-28.md](SECURITY_REMEDIATION_2026-12-28.md) (N1–N6, A1–A5), [SUPABASE_SECURITY_AUDIT.md](SUPABASE_SECURITY_AUDIT.md) (S1–S12), [SUPABASE_REMEDIATION_PLAN.md](SUPABASE_REMEDIATION_PLAN.md) §5.4 (V1, V2).

## 1. Hasil pemeriksaan produksi

| Area | Hasil |
|---|---|
| RLS | 12/12 tabel `public` RLS aktif; 41 policy. Policy tulis untuk anon hanya `aspirations: public submit` (dengan batas panjang). `dad_registrations`: hanya SELECT/UPDATE/DELETE untuk `authenticated` lewat `can_manage_dad()`; tidak ada INSERT klien |
| Grants | `TRUNCATE`/`REFERENCES`/`TRIGGER` untuk anon/authenticated: 0. CRUD tabel tetap ada (standar Supabase, dibatasi RLS). `profiles`: hanya SELECT; `system_logs`: SELECT+INSERT; `dad_registrations`: tanpa INSERT |
| Default privilege | Peran `postgres`: tabel baru anon/authenticated `arwd` (tanpa `Dxtm`). Fungsi baru di `public` tetap otomatis bisa dieksekusi anon (default platform). Default milik `supabase_admin` adalah bawaan platform |
| Fungsi SECURITY DEFINER | 6 fungsi, semua `search_path=""`. `handle_new_user` dan `guard_profile_role` tidak bisa dieksekusi anon/authenticated. `private.is_admin/is_superadmin/dashboard_role/can_manage_dad` bisa dieksekusi (dibutuhkan policy), skema `private` tidak diekspos PostgREST. Fungsi `public` yang bisa dieksekusi anon: 0. `rpc/handle_new_user`: 404 |
| Trigger | `auth.users: on_auth_user_created`, `profiles: guard_profile_role`, keduanya aktif. `profiles.role` tanpa default |
| Akun | 2 akun Auth (1 superadmin, 1 admin), semuanya punya role, 0 diblokir, 0 faktor MFA |
| Auth | `disable_signup: true`, `mailer_autoconfirm: false`, provider aktif hanya email |
| Security Advisor | 1 lint: `auth_leaked_password_protection` (WARN). Lint lain 0 |
| Akses anon (REST) | `dad_registrations`, `profiles`, `system_logs`, `aspirations`: `[]`. `site_settings`: hanya `is_dad_open` dan `web_settings`. Berita non-published: `[]` |
| Storage | `dad_photos`/`dad_payments` privat (URL publik: `Bucket not found`; list anon: `[]`), dengan batas ukuran dan MIME. 4 bucket konten publik tanpa batas ukuran/MIME. 6 policy Storage, semuanya admin |
| Objek DAD | 98 (49/49): 84 UUID dirujuk DB, 14 kelas A bernama lama dan tidak dirujuk |
| Data DAD | 42 pendaftar `pending`; `is_dad_open: false` |
| API | `POST /api/dad/register` dari origin asing: 403 |
| Header situs | HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, `X-XSS-Protection: 0`. CSP masih `Report-Only` |
| Konsistensi migrasi | Skema `supabase_migrations` tidak ada (semua migrasi diterapkan manual lewat SQL Editor). Efek tiap migrasi ada di produksi: `…1210` (skema `private`, policy), `…1211` (kolom selesai di `agendas`), `…1212` (`dashboard_role` cek ban), `…0000` (guard role, batas aspirasi), `…0100` (bucket privat, policy DAD), `…0200` (`search_path`), `…0300` (policy template hilang), `…0400` (grant), `…0500` (`jsonb`) |

## 2. Temuan yang sudah diselesaikan

| ID | Temuan | Bukti |
|---|---|---|
| KZN-01, KZN-16 | Next.js rentan, dependensi rentan | `next` 16.5.1 dikunci |
| KZN-02, N1, S1 | Akun daftar sendiri bisa jadi admin | Sign-up mati, `guard_profile_role` aktif, `handle_new_user` diperbaiki |
| KZN-03 | Role hanya ditegakkan di client | Proxy + API login mewajibkan role |
| KZN-04, S2, S3, N3 | File DAD publik / insert anon | Bucket privat, signed URL, insert hanya lewat server |
| KZN-05 | Stored XSS di JSON-LD | `serializeJsonLd()` |
| KZN-06 | Berita draft terbaca publik | Policy + filter; anon `[]` |
| KZN-07 | Mass assignment insert anonim | Insert DAD lewat route server; aspirasi dibatasi policy |
| KZN-08 | Log login lewat client anon | Ditulis dengan service role; anon tanpa INSERT `system_logs` |
| KZN-11 | Fallback secret HMAC | Fallback dihapus |
| KZN-12, N5 | Kekurangan `/api/users` | Origin, UUID, error generik |
| KZN-14 | Nonaktif akun tidak berfungsi | Ban Supabase Auth |
| N2 | Akses Role Admin hanya menyembunyikan menu | Proxy + `can_manage_dad()` |
| N4, A1, A2, A3, A4 | `pwmu_url`, sisa file saat hapus, CSV injection, panjang aspirasi, `created_at` | Kode + policy |
| S4 | `site_settings` boolean | `jsonb`, simpan Pengaturan Web lulus |
| S5 | 71 file DAD tanpa rujukan | 57 dihapus; 14 kelas A menunggu panitia |
| S6 | `handle_new_user` tanpa `search_path` | `search_path=""`, tanpa execute anon |
| S7 | Policy template | Dihapus |
| S9 | Grant berlebih | `TRUNCATE`/`REFERENCES`/`TRIGGER` 0 |
| V1 | Nama objek memuat nama pendaftar | 84 objek → UUID ([DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md)) |
| V2 | Signed URL di ekspor | Commit `64de9ce`, `d9b1ef0` |

## 3. Temuan yang masih terbuka

| ID | Temuan | Tingkat | Catatan |
|---|---|---|---|
| O1 (KZN-09) | Batas percobaan login disimpan di memori per instance | Medium | Batas nyata = batas × jumlah instance Vercel |
| O2 (KZN-10) | Aspirasi bisa di-spam lewat REST (tanpa rate limit/CAPTCHA) | Medium | Panjang sudah dibatasi |
| O3 | Rate limit `/api/dad/register` di memori per instance | Medium | Relevan saat DAD dibuka |
| O4 | Akun dashboard tanpa MFA (0 faktor) | Medium | 2 akun dengan akses data pribadi 42 pendaftar |
| O5 | CSP masih `Report-Only` | Low | Belum memblokir apa pun |
| O6 (KZN-15) | `system_logs.admin_name` diisi dari browser | Low | Admin bisa memalsukan nama di log |
| O7 | Fungsi baru di `public` otomatis bisa dieksekusi anon (default privilege) | Low | Saat ini 0 fungsi terdampak; risiko muncul bila ada fungsi SECURITY DEFINER baru |
| O8 | Bucket konten publik tanpa batas ukuran/MIME | Low | Hanya admin yang bisa upload |
| O9 (A5) | Gambar konten tertinggal saat baris dihapus | Low | Bukan data pribadi |
| O10 | Alur produksi B1–B5 belum diuji (buka DAD, insert service role, ubah status, hapus) | Low | Lulus di lokal; diuji saat DAD dibuka berikutnya |
| O11 (KZN-17) | API key masih format JWT legacy | Info | Tidak bocor; migrasi ke key baru = rotasi kredensial, butuh persetujuan |
| O12 (KZN-18) | Preview menerima `SUPABASE_SERVICE_ROLE_KEY` produksi | ~~High~~ **Diperbaiki** | Diverifikasi di Vercel 29 Des 2026: service role key dan anon key bertarget Production + Preview; URL hanya Production. Target Preview dihapus dari `SUPABASE_SERVICE_ROLE_KEY` (08:58 UTC, nilai tidak diubah, tanpa redeploy). Berlaku mulai deployment berikutnya. Preview kini tidak punya kredensial yang melewati RLS |
| O15 | `LOGIN_GUARD_SECRET` tidak diset; HMAC login guard dan tiket DAD memakai service role key | ~~Low~~ **Diperbaiki** | PR #2 (merge `3b9a6b2`, 29 Des 2026 09:27 UTC). Lihat §8 |
| O13 (S10) | Kolom `profiles.superadmin` tidak dipakai | Info | Tidak berdampak |
| O14 (S11) | Riwayat migrasi tidak tercatat di `supabase_migrations` | Info | Efek diverifikasi manual (§1) |

## 4. Risiko yang diterima

| Risiko | Alasan |
|---|---|
| Leaked password protection mati | Tidak tersedia di paket Free. Sign-up mati; hanya 2 akun |
| Grant CRUD tabel ke anon/authenticated | Pola standar Supabase; RLS aktif di semua tabel dan diuji |
| Default privilege milik `supabase_admin` | Bawaan platform, tidak bisa diubah pengguna |
| Fungsi `private.*` bisa dieksekusi anon | Dibutuhkan policy; mengembalikan false untuk anon; skema tidak diekspos |
| `web_settings` terbaca publik | Dibutuhkan halaman publik (maintenance, pengumuman, nomor WhatsApp yang memang publik) |
| Backup V1/S5 dan mapping di laptop | Satu-satunya jalan pemulihan; memuat data pribadi tanpa enkripsi tambahan. Dipertahankan atas instruksi pengguna |
| `restore`/`rollback` hanya diuji lokal | Pengujian di produksi berarti mengubah data |
| Tab dashboard lama memegang path lama | Hilang sesudah reload |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` tetap bertarget Preview | Diputuskan pengguna 29 Des 2026. Key publik (ada di bundle browser), dibatasi RLS; Preview tidak punya URL Supabase. UI Vercel menolak mengubah target variabel Secret berawalan `NEXT_PUBLIC_` tanpa membuat ulang variabel |
| Header IP (`x-forwarded-for`) | Aman di Vercel (N6) |

## 5. Keputusan yang menunggu

| Pemilik | Keputusan |
|---|---|
| Panitia | 14 objek kelas A (bernama lama, memuat nama orang, tidak dirujuk DB): dipertahankan, dihapus, atau di-rename |
| Pengguna | Kapan `v1-backup`, `v1-map.json`, dan `s5-backup` boleh dihapus |
| Pengguna | Rotasi ke API key baru (O11) |

## 6. Rekomendasi tindak lanjut

**Prioritas 1 (sebelum DAD dibuka lagi)**

1. Aktifkan MFA (TOTP) untuk 2 akun dashboard (O4).
2. Putuskan nasib 14 objek kelas A, lalu jadwalkan penghapusan backup lokal. Sampai dihapus, simpan folder backup di disk terenkripsi (BitLocker) dan jangan disinkronkan ke cloud.
3. Saat DAD dibuka: jalankan B1–B5 dengan satu pendaftar uji, lalu tutup lagi (O10).

**Prioritas 2**

4. Rate limit bersama (mis. tabel Postgres atau KV) untuk login, aspirasi, dan pendaftaran DAD; atau CAPTCHA (Turnstile) di form publik (O1–O3).
5. Pindahkan CSP dari `Report-Only` ke penegakan sesudah laporan pelanggaran bersih (O5).
6. Cabut default EXECUTE fungsi `public` untuk anon/authenticated lewat migrasi baru, diuji lokal dulu (O7).

**Prioritas 3**

7. Isi `admin_name` log dari trigger server, bukan dari browser (O6).
8. Batas ukuran dan MIME untuk bucket konten (O8); hapus gambar konten saat barisnya dihapus (O9).
9. ~~Set `LOGIN_GUARD_SECRET` khusus Production (O15)~~ Selesai, §8.
10. Rotasi ke API key baru Supabase saat ada jendela pemeliharaan, dengan persetujuan (O11).
11. Hapus kolom `profiles.superadmin` dan mulai memakai riwayat migrasi CLI (O13, O14).

## 7. Tidak diperiksa

- `npm audit` tidak dijalankan ulang (mengirim daftar dependensi ke registry). Versi `next` dicek dari `package.json`.
- Konfigurasi Vercel (environment preview, variabel) tidak diperiksa.
- Log Supabase di luar 24 jam tidak tersedia.
- Tidak ada pengujian aktif atau eksploitasi terhadap produksi.

## 8. Penutupan O15 (29 Des 2026)

| Langkah | Hasil |
|---|---|
| Kode | PR #2: HMAC `signToken`/`verifyToken` hanya dari `LOGIN_GUARD_SECRET`; tanpa secret, guard login memakai secret sementara per instance dan menulis satu peringatan di log production; `/api/dad/register` menolak 503 di production. `.env.example` di-track (placeholder saja) |
| Uji | `npm test` 36/0, `tsc`, `eslint` file terkait, `next build` lulus. Tes mutasi terisolasi: fallback lama, secret diabaikan, dan secret di-cache masing-masing digagalkan tes yang sesuai |
| Vercel | `LOGIN_GUARD_SECRET` tipe Secret, target Production saja (diisi pengguna; nilai tidak dibaca). Preview tetap tanpa URL Supabase dan service role key (O12) |
| Merge | `3b9a6b2` ke `main` (merge commit). Approval GitHub tidak bisa diberikan oleh akun penulis PR; `main` tanpa branch protection |
| Deploy | Production `READY` dari `3b9a6b2` |
| Validasi production | Beranda dan `/login` 200. Satu login gagal dengan email `.invalid.test`: cookie guard diset, 5 GET berturut-turut membaca `attemptsUsed 1, attemptsLeft 2`; cookie palsu ditolak (0). `POST /api/dad/register` tanpa data: 400 validasi, bukan 503 (secret terbaca). Dashboard dan Pendaftar DAD (role admin, sesi yang sudah ada): 42 pendaftar, 10/10 foto halaman 1 dari path UUID. Runtime log 30 menit: 0 error, tidak ada pesan secret kosong |
| Belum diuji | Login admin baru dengan password (Claude tidak memasukkan password); sesi admin yang ada tetap berlaku sesudah deploy. Alur DAD `prepare`→`complete` (DAD tutup) |

Preview tetap gagal build dengan `supabaseUrl is required`: keterbatasan isolasi O12 yang disengaja, bukan kegagalan production.
