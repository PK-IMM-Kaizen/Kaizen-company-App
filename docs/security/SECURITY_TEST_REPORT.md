# Laporan Pengujian Keamanan

**Tanggal:** 2026-12-10 · **Lingkungan:** workstation lokal Windows 11, Node 24.19.0, Docker Desktop. **Tidak ada pengujian aktif yang dijalankan ke produksi.** Satu-satunya request ke produksi adalah membaca endpoint publik pengaturan Supabase Auth.

## 1. Metodologi

1. Analisis statis: review manual, Semgrep, gitleaks, dan `npm audit`.
2. Build dan kualitas: `tsc --noEmit`, ESLint, dan `next build`.
3. Pengecekan HTTP terhadap build produksi yang dijalankan lokal (`next start`, port 3123). Setiap request berhenti sebelum mencapai Supabase atau dikirim tanpa sesi.
4. Database: pengujian RLS di container `postgres:17-alpine` sekali pakai. Container ini mengemulasikan role Supabase (`anon`, `authenticated`, `service_role`), `auth.uid()` (dari `request.jwt.claims`), dan tabel `storage`, hanya dengan pengguna dan data dummy. Jalankan dengan `bash supabase/tests/rls/run.sh`; output lengkapnya ada di [rls-test-output.txt](rls-test-output.txt).

Kondisi RLS "sebelum" adalah baseline longgar yang **disimulasikan**, meniru template policy dashboard Supabase. Itu **bukan** kondisi produksi, yang belum diperiksa. Baseline ini dipakai untuk membuktikan bahwa migrasi benar-benar menggantikan policy semacam itu.

## 2. Hasil

### 2.1 Analisis statis

| Pengecekan | Sebelum | Sesudah | Status |
|---|---|---|---|
| `npm audit` | 12 kerentanan (2 critical, 3 high, 7 moderate) | **0** | LULUS |
| gitleaks, riwayat git (83 commit) | 0 kebocoran | 0 kebocoran | LULUS |
| gitleaks, working tree tanpa `node_modules`/`.next` | 2 temuan, keduanya di `.env.local` (ada di gitignore, tidak pernah di-commit): wajar | sama | LULUS |
| Service-role key di bundle client (`.next/static`, 78 file) | n/a (belum di-build) | 0 temuan | LULUS |
| Semgrep 1.188.0, 6 paket rule | 0 temuan / 95 file | 0 temuan / 98 file | LULUS (catatan: KZN-05 terlewat oleh Semgrep dan ditemukan secara manual) |

### 2.2 Build dan kualitas

| Pengecekan | Hasil | Status |
|---|---|---|
| `tsc --noEmit` | 0 error | LULUS |
| `next build` (16.5.1) | berhasil, 31 route | LULUS |
| ESLint, seluruh project | 82 error / 56 warning, **semuanya sudah ada sebelumnya** (kebanyakan `no-explicit-any`); 0 berasal dari perubahan ini (dicek baris per baris terhadap diff) | LULUS (tanpa regresi) |
| Tes otomatis yang ada | repo tidak punya tes | TIDAK DIUJI |

### 2.3 Pengecekan HTTP (build produksi lokal)

| Pengujian | Diharapkan | Hasil | Status |
|---|---|---|---|
| Security header di `/login` | XFO DENY, nosniff, Referrer-Policy, `X-XSS-Protection: 0`, Permissions-Policy, HSTS, COOP, CSP-Report-Only, tanpa `X-Powered-By` | semua ada, `X-Powered-By` tidak ada | LULUS |
| `GET /dashboard` tanpa sesi | redirect ke /login | 307 → /login | LULUS |
| `GET /dashboard/users` tanpa sesi | redirect ke /login | 307 → /login | LULUS |
| `GET /api/users` tanpa sesi | 401 | 401 `Unauthorized` | LULUS |
| `POST /api/users` dengan `Origin: https://evil.example` | 403 | 403 | LULUS |
| `DELETE /api/users` same-origin, tanpa sesi | 401 | 401 | LULUS |
| `POST /api/auth/login` lintas origin | 403 | 403 | LULUS |
| Honeypot login | 400 + dihitung sebagai percobaan | 400, `attemptsLeft: 2` | LULUS |
| Cache `/api/*` | `no-store` | `Cache-Control: no-store` | LULUS |
| Serializer JSON-LD dengan `</script><script>alert(1)</script>` | tidak ada `</script>` di output, JSON tetap bisa di-parse | `</script>…`, parse ulang berhasil | LULUS |

### 2.4 RLS / Storage (Postgres lokal)

| Putaran | Lulus | Gagal |
|---|---|---|
| Baseline simulasi (sebelum migrasi) | 43 | **58** |
| Sesudah 3 migrasi (keamanan, `agenda_completed`, `dashboard_role_respects_ban`) | **102** | **0** |
| Migrasi diterapkan dua kali (idempoten) | berhasil | — |

Cakupan 102 pengecekan, termasuk 6 untuk kolom `agendas.is_completed` (publik bisa baca tapi tidak bisa mengubah; admin bisa menandai selesai dan mengaktifkan kembali) dan 5 untuk **admin yang dinonaktifkan/di-ban** (tidak bisa membaca data DAD, aspirasi, dan bukti bayar, serta tidak bisa mengubah konten):
* Pembacaan oleh anon: berita terbit vs draft, data pribadi, log, profil, dan pengaturan non-publik.
* Percobaan mass assignment oleh anon: DAD yang sudah "terverifikasi", URL foto eksternal, aspirasi berstatus selesai, log palsu.
* Storage oleh anon: upload ke folder atau bucket admin, serta melihat daftar, menimpa, dan menghapus bukti pembayaran.
* Akun "member" yang mendaftar sendiri: menaikkan role, data pribadi, mengubah konten, pengaturan, storage.
* Akun terautentikasi tanpa profil.
* CRUD admin di semua tabel dan bucket, serta batas khusus superadmin.
* Superadmin yang tersimpan sebagai `' SuperAdmin '` (normalisasi).
* Pengecekan struktur: tidak ada policy tulis tanpa syarat, policy storage global terhapus, policy bucket lain tetap ada, bucket privat, `search_path` terkunci.

Contoh kegagalan baseline yang diperbaiki migrasi: `anon | read dad_registrations PII`, `authenticated | stranger: escalate own role`, `stranger: change web_settings`, `anon | storage: list payment proofs`, `anon | forge system_logs`.

## 3. Tidak diuji / terblokir

| Area | Status | Alasan |
|---|---|---|
| Policy RLS produksi yang aktif | TERBLOKIR | Butuh akses DB; pengujian di produksi dilarang. Jalankan `supabase/audit/01_inspect_current_security.sql` |
| Migrasi terhadap skema asli | TIDAK DIUJI | Tipe kolom disimpulkan dari kode. Harus diterapkan ke branch Supabase atau staging dulu |
| Perilaku layanan Supabase Storage (penegakan MIME/ukuran, signed URL) | TIDAK DIUJI | Emulasi lokal hanya mencakup policy `storage.objects`, bukan Storage API |
| Alur login lengkap dan semua halaman dashboard setelah perubahan | TIDAK DIUJI | Butuh kredensial dan akan mengenai Auth produksi; lakukan di preview + staging |
| DAST (OWASP ZAP) | TIDAK DIUJI | Tidak ada target staging |
| Pelanggaran CSP saat browsing sungguhan | TIDAK DIUJI | Header Report-Only dipasang justru untuk mengamati ini |
| Pengaturan Vercel (Deployment Protection, env var preview) | TIDAK DIUJI | Tidak ada akses dashboard |

## 4. Risiko yang tersisa

Sebelum langkah 1–5 di [urutan rollout](SECURITY_REMEDIATION.md#5-urutan-rollout-wajib) selesai, **KZN-02 tetap menjadi risiko utama**. Perubahan kode tidak melindungi data yang bisa di-query langsung dari browser. Lulus scan tidak berarti aplikasi sudah aman.
