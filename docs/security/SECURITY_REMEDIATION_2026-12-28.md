# Remediasi Keamanan — 28 Desember 2026

Lanjutan dari [SECURITY_AUDIT.md](SECURITY_AUDIT.md) dan [SECURITY_REMEDIATION.md](SECURITY_REMEDIATION.md). Halaman ini mencatat perbaikan yang sudah diterapkan. Sesuai [aturan folder ini](README.md), risiko yang masih terbuka dan kondisi operasional Production tidak dicatat di sini.

## 1. Temuan yang diperbaiki

| # | Temuan | Perbaikan |
|---|---|---|
| N1 | Akun hasil pendaftaran mandiri berpotensi langsung mendapat role dashboard | Guard role `profiles` (migrasi `20261228000000`) |
| 1 | Pendaftaran DAD tetap diterima setelah ditutup | Diperiksa di server dan di RLS |
| 3 | Upload anonim tanpa batas ke bucket DAD | Upload hanya lewat signed upload URL dari server |
| A1 | Pendaftar yang dihapus meninggalkan foto dan bukti bayar | File ikut dihapus |
| N3 | Foto pendaftar di bucket publik | `dad_photos` privat, dibaca lewat signed URL |
| N2 | "Akses Role Admin" hanya menyembunyikan menu | Ditegakkan di proxy dan RLS (`can_manage_dad()`) |
| 2 | File tertinggal saat pendaftaran gagal | Dibersihkan oleh server |
| 4 | Akun baru bisa tersimpan tanpa role | `/api/users` memeriksa role tersimpan dan membatalkan akun bila gagal |
| 5 | Login guard tanpa test | Unit test `tests/loginGuard.test.mjs` |
| A2 | Ekspor CSV bisa menjalankan formula spreadsheet | Sel disanitasi |
| A3 | Aspirasi tanpa batas panjang | Batas panjang di DB dan form |
| 6 | Maintenance hanya overlay | DAD ditolak server saat maintenance |
| 9 | URL project Supabase hard-coded di RLS | Baris baru menyimpan nama objek |
| N4 | `pwmu_url` dirender tanpa cek skema | Hanya http/https |
| N5 | PATCH role ke profil yang tidak ada tetap sukses | Ditolak |
| A4 | `created_at` aspirasi dari jam browser | Default database |
| A5 | Gambar konten tertinggal saat baris dihapus | Gambar berita, produk, dan pengurus ikut dihapus (PR #8) |
| 7, 8, 10 | Kode mati dan opsi cookie berulang | Dihapus / dipusatkan |

## 2. Perubahan database

| Migrasi | Isi |
|---|---|
| `20261228000000_profile_role_guard.sql` | Guard role `profiles`, hapus default role, batas panjang aspirasi, `aspirations.created_at default now()` |
| `20261228000100_dad_server_registration.sql` | Cabut insert dan upload anon DAD, unique `bukti_pembayaran_path`, `dad_photos` privat, `private.can_manage_dad()` |

Urutan penerapan: migrasi `…0000` → deploy kode → migrasi `…0100`. Keduanya satu transaksi dan aman dijalankan berulang.

## 3. Pengujian

| Pemeriksaan | Hasil |
|---|---|
| `bash supabase/tests/rls/run.sh` | AFTER 123 pass / 0 fail ([rls-test-output.txt](rls-test-output.txt)) |
| `npx tsc --noEmit` | 0 error |
| `npm run build` | lulus |
| `npm test` | lulus |
| Endpoint `/api/dad/register` (lokal) | origin asing 403; input rusak, MIME atau ukuran salah 400; permintaan berlebih 429 |
| Bundle browser | service role key tidak ditemukan |

Peran yang diuji di RLS: anon, akun tanpa role, akun tanpa profil, akun hasil pendaftaran, admin, admin nonaktif, admin yang dibatasi, superadmin, dan service role.
