# SRS (Software Requirements Specification) — PK IMM Kaizen Web

> Versi 1.0 · 2026-12-10 · Mengacu pada struktur IEEE 830 / ISO/IEC/IEEE 29148 (disederhanakan)
> Dokumen terkait: [PRD](PRD.md) · [Arsitektur](../technical/architecture.md) · [API](../technical/api-specification.md) · [Database](../technical/database-design.md)

## 1. Pendahuluan

### 1.1 Tujuan
Dokumen ini merinci kebutuhan perangkat lunak website PK IMM Kaizen secara terukur, sebagai acuan pengembangan, pengujian, dan pemeliharaan.

### 1.2 Cakupan
Sistem terdiri dari website publik, layanan publik (DAD, aspirasi, twibbon, katalog), dan dashboard admin. Sistem **tidak** memproses pembayaran secara otomatis dan **tidak** mengirim notifikasi.

### 1.3 Istilah

| Istilah | Arti |
|---|---|
| DAD | Darul Arqam Dasar, perkaderan tingkat dasar IMM |
| BPH | Badan Pengurus Harian |
| Ekowir | Ekonomi & Kewirausahaan / Kaizen Company |
| RLS | Row Level Security Postgres, aturan akses per baris di database |
| Admin | Akun dengan `profiles.role = 'admin'` |
| Superadmin | Akun dengan `profiles.role = 'superadmin'` |

## 2. Deskripsi umum

### 2.1 Perspektif produk
Aplikasi Next.js 16 yang di-hosting di Vercel. Data, autentikasi, dan file disimpan di Supabase. Sebagian besar halaman mengakses Supabase langsung dari browser; aturan akses ditegakkan oleh RLS. Lihat [arsitektur](../technical/architecture.md).

### 2.2 Kelas pengguna

| Kelas | Autentikasi | Hak |
|---|---|---|
| Pengunjung | tidak | membaca konten publik, mengirim aspirasi dan pendaftaran DAD, membuat twibbon |
| Admin | email + password | mengelola konten, DAD, aspirasi, agenda; buka/tutup DAD |
| Superadmin | email + password | semua hak admin + organisasi, akun, pengaturan web |

### 2.3 Lingkungan operasi
- Browser modern (Chrome, Edge, Firefox, Safari; desktop dan mobile) dengan JavaScript aktif.
- Twibbon membutuhkan `MediaRecorder` dan Canvas (browser modern).
- `crypto.randomUUID()` untuk nama file upload membutuhkan HTTPS (atau localhost).

### 2.4 Batasan
- Backend sepenuhnya Supabase; tidak ada server database sendiri.
- Akun pengurus hanya dibuat oleh superadmin (bukan pendaftaran mandiri).
- Hosting serverless (Vercel): state in-memory tidak dibagi antar-instance.

### 2.5 Asumsi dan ketergantungan
- Tabel dan bucket Supabase sesuai [desain database](../technical/database-design.md).
- Migrasi keamanan `supabase/migrations/20261210000000_security_hardening.sql` sudah diterapkan di produksi (**belum**, per tanggal dokumen).

## 3. Kebutuhan fungsional

Format: **ID — deskripsi.** *Input → proses → output / aturan.*

### 3.1 Konten publik
- **SRS-PUB-01 — Beranda.** Menampilkan 3 berita `published` terbaru, agenda aktif (`is_completed` bukan `true`), BPH (Ketua Umum, Sekretaris Umum, Bendahara Umum), dan video profil.
- **SRS-PUB-02 — Daftar berita.** Menampilkan semua berita `published`, terbaru dulu, dengan filter kategori dan pencarian judul/ringkasan. Di-cache ulang tiap 5 menit.
- **SRS-PUB-03 — Detail berita.** Diakses lewat `/berita/<slug>` atau `/berita/<id>`. Hanya berita `published`; selain itu tampil halaman tidak ditemukan. Menampilkan galeri, tautan PWMU.CO (jika ada), dan 3 berita terkait.
- **SRS-PUB-04 — Kepengurusan, Bidang, Alumni, Profil, Kontak.** Data diambil dari tabel masing-masing; Kontak menampilkan data `organization_profile` dan peta.
- **SRS-PUB-05 — Kaizen Company.** Menampilkan produk berstatus tersedia beserta harga, info preorder, dan tombol WhatsApp.

### 3.2 Aspirasi
- **SRS-ASP-01** — Input: nama (opsional, kosong = "Anonim"), kategori (wajib), pesan (wajib).
- **SRS-ASP-02** — Kategori: Kritik & Saran Organisasi, Ide Program Kerja, Fasilitas & Layanan Kemahasiswaan, Aduan Khusus, Lainnya.
- **SRS-ASP-03** — Disimpan ke `aspirations` dengan `status = 'unread'`. Publik tidak bisa membaca aspirasi yang sudah dikirim.

### 3.3 Pendaftaran DAD
- **SRS-DAD-01 — Status.** Jika `site_settings.is_dad_open` bernilai false, form ditutup overlay.
- **SRS-DAD-02 — Langkah 1 Data diri:** nama lengkap, nomor WhatsApp/HP, tempat lahir, tanggal lahir (semua wajib).
- **SRS-DAD-03 — Langkah 2 Kampus:** NIM, program studi, asal daerah, alamat tinggal sekarang (semua wajib).
- **SRS-DAD-04 — Langkah 3 Foto:** gambar (JPG/PNG/WEBP), maks. 10 MB.
- **SRS-DAD-05 — Langkah 4 Pembayaran:** menampilkan nominal dan rekening tujuan; upload bukti (gambar atau PDF) maks. 5 MB.
- **SRS-DAD-06 — Validasi.** Tiap langkah divalidasi sebelum lanjut; langkah yang sudah dilewati bisa dibuka lagi.
- **SRS-DAD-07 — Penyimpanan.** Foto ke bucket `dad_photos`, bukti ke `dad_payments` dengan nama file acak (UUID). Data ke `dad_registrations` berstatus `pending`. Jika gagal, file yang sudah terunggah dicoba dihapus.
- **SRS-DAD-08 — Hasil.** Menampilkan ID card yang bisa diunduh dan tombol grup WhatsApp peserta.

### 3.4 Twibbon
- **SRS-TWB-01** — Pengguna mengunggah foto, menggeser dan memperbesar/memperkecilnya di atas bingkai video.
- **SRS-TWB-02** — Tombol unduh merekam video twibbon (±25 detik) dalam format MP4 atau WebM, tergantung dukungan browser.
- **SRS-TWB-03** — Pengguna mengisi biodata dan motivasi, lalu menyalin caption. Semua proses terjadi di browser; tidak ada data yang dikirim ke server.

### 3.5 Autentikasi
- **SRS-AUTH-01** — Login dengan email + password melalui `POST /api/auth/login`.
- **SRS-AUTH-02** — Hanya akun dengan role `admin`/`superadmin` di `profiles` yang diterima. Akun lain ditolak dengan pesan generik.
- **SRS-AUTH-03** — 3 percobaan gagal → login dikunci 5 menit (per IP, email, dan cookie). Maks. 12 request/menit per IP.
- **SRS-AUTH-04** — Setiap login berhasil, gagal, dan diblokir dicatat ke `system_logs`.
- **SRS-AUTH-05** — Akses `/dashboard/*` tanpa sesi valid dan role dashboard dialihkan ke `/login`. Admin yang membuka halaman khusus superadmin dialihkan ke `/dashboard`.
- **SRS-AUTH-06** — Logout menghapus sesi Supabase dan data role di browser.
- **SRS-AUTH-07** — Akun yang dinonaktifkan superadmin tidak bisa login dan langsung kehilangan akses dashboard serta data.

### 3.6 Dashboard admin
- **SRS-ADM-01 Ringkasan** — jumlah berita terbit, draft, produk aktif, total produk, pengurus, alumni; 5 berita terbaru; 3 aktivitas terakhir.
- **SRS-ADM-02 Berita** — tambah/ubah/hapus. Sumber: *Berita Internal Kaizen* atau *Sinkronisasi PWMU.CO* (wajib URL PWMU). Kolom: judul (wajib), slug otomatis, ringkasan, isi, kategori, penulis, tanggal rilis, cover (upload atau URL), galeri, status *Draft* atau *Terbit*.
- **SRS-ADM-03 Agenda** — tambah/ubah/hapus (judul, tanggal, bulan, waktu, lokasi, gambar opsional). Filter Semua/Aktif/Selesai. Tombol tandai selesai / tampilkan kembali menyimpan `agendas.is_completed`; agenda selesai disembunyikan dari beranda untuk semua pengunjung dan terlihat sama oleh semua admin. Tanda lama dari `localStorage` dipindahkan otomatis ke database saat admin membuka halaman Agenda.
- **SRS-ADM-04 Kepengurusan** — tambah/ubah/hapus pengurus (nama, jabatan, bidang/BPH, foto 1:1).
- **SRS-ADM-05 Bidang** — ubah deskripsi dan foto bidang (daftar bidang tetap).
- **SRS-ADM-06 Alumni** — tambah/ubah/hapus (nama, angkatan, peran/profesi, prestasi, bio, foto maks. 2 MB).
- **SRS-ADM-07 Produk Ekowir** — tambah/ubah/hapus (nama, deskripsi, harga, kategori, tersedia, gambar, preorder + estimasi + minimal DP).
- **SRS-ADM-08 Pendaftar DAD** — cari (nama/NIM/HP/prodi), filter status, detail, lihat bukti bayar, ubah status (Menunggu/Terverifikasi/Ditolak), hapus, pratinjau/cetak ID card, ekspor CSV, unduh ZIP (data + bukti), buka/tutup pendaftaran.
- **SRS-ADM-09 Aspirasi** — cari, filter kategori dan status, detail, ubah status (Menunggu/Diproses/Selesai) dengan catatan, hapus.
- **SRS-ADM-10 Paginasi** — daftar panjang ditampilkan per halaman.
- **SRS-ADM-11 Log aktivitas** — aksi penting dicatat ke `system_logs`.

### 3.7 Superadmin
- **SRS-SA-01 Profil organisasi** — nama, singkatan, tahun berdiri, deskripsi, alamat, email, Instagram, WhatsApp, logo.
- **SRS-SA-02 Pengguna & Akses** — buat akun (email, password 8–72 karakter, role), ubah role/password, hapus akun, **aktifkan/nonaktifkan** akun (dengan konfirmasi). Akun nonaktif di-ban di Supabase Auth: tidak bisa login, sesi berjalan ditolak, dan RLS menolak aksesnya. Tidak bisa menghapus, menonaktifkan, atau menurunkan role akun sendiri.
- **SRS-SA-03 Pengaturan Web** —
  - *Akses Halaman Publik:* aktif/nonaktifkan tiap halaman publik; maintenance global.
  - *Tampilan Maintenance:* judul dan pesan.
  - *Akses Role Admin:* halaman dashboard mana yang terlihat oleh admin.
  - *Pengaturan Lainnya:* tombol WhatsApp bantuan + nomornya, pengumuman (banner) + teksnya, status pendaftaran DAD.
- **SRS-SA-04** — Halaman publik yang dinonaktifkan menampilkan layar maintenance dengan pesan yang diatur.

## 4. Kebutuhan antarmuka eksternal

| Antarmuka | Keterangan |
|---|---|
| UI | Responsif, mobile-first; notifikasi memakai SweetAlert2 |
| Supabase Auth / REST / Storage | Melalui `@supabase/supabase-js` dan `@supabase/ssr` |
| API internal | `/api/auth/login`, `/api/users` — lihat [API spec](../technical/api-specification.md) |
| WhatsApp | Deep link `wa.me` untuk pemesanan, kontak, grup peserta |
| Google Maps | Embed di halaman Kontak |
| PWMU.CO | Tautan berita eksternal |

## 5. Kebutuhan non-fungsional

### 5.1 Keamanan
- **SRS-SEC-01** — Semua otorisasi data ditegakkan oleh RLS (lihat matriks di [SECURITY_REMEDIATION](../security/SECURITY_REMEDIATION.md#2-rincian-migrasi)); UI dan proxy hanya pertahanan tambahan.
- **SRS-SEC-02** — Service-role key hanya dipakai di server dan tidak boleh ada di bundle browser.
- **SRS-SEC-03** — Data DAD, aspirasi, log, dan bukti bayar tidak bisa dibaca publik maupun akun non-admin.
- **SRS-SEC-04** — Bukti bayar disajikan lewat signed URL yang kedaluwarsa dalam 1 jam.
- **SRS-SEC-05** — Header keamanan: HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP, CSP (report-only).
- **SRS-SEC-06** — Konten dinamis yang masuk ke `<script>` JSON-LD harus di-escape.
- **SRS-SEC-07** — Pesan error dari server tidak membocorkan detail internal.

### 5.2 Privasi
- **SRS-PRV-01** — Data pribadi peserta DAD hanya untuk keperluan kegiatan, dan harus dihapus setelah masa simpan yang ditetapkan organisasi (UU PDP No. 27/2022).

### 5.3 Performa dan ketersediaan
- **SRS-PRF-01** — Halaman publik statis/ISR bila memungkinkan; daftar berita di-revalidate 5 menit, sitemap 1 jam.
- **SRS-AVL-01** — Maintenance bisa diaktifkan tanpa deploy ulang.

### 5.4 Kualitas kode
- **SRS-QLT-01** — `tsc --noEmit` dan `next build` harus lulus sebelum deploy.
- **SRS-QLT-02** — Uji RLS `bash supabase/tests/rls/run.sh` harus 0 gagal sebelum migrasi baru diterapkan.

## 6. Kebutuhan data
Lihat [desain database](../technical/database-design.md) untuk tabel, kolom, bucket, dan hak akses.

## 7. Ketertelusuran

| PRD | SRS |
|---|---|
| FR-01 – FR-03 | SRS-PUB-01 – 04 |
| FR-04 | SRS-ASP-01 – 03 |
| FR-05, FR-06 | SRS-DAD-01 – 08 |
| FR-07 | SRS-TWB-01 – 03 |
| FR-08 | SRS-PUB-05 |
| FR-09 | SRS-AUTH-01 – 06 |
| FR-10 – FR-15, FR-19 | SRS-ADM-01 – 11 |
| FR-16 – FR-18 | SRS-SA-01 – 04 |

## 8. Keterbatasan dan isu yang diketahui

| ID | Isu | Dampak | Usulan |
|---|---|---|---|
| ISU-01 | ~~Status "agenda selesai" hanya di `localStorage` browser admin~~ | **Diperbaiki di kode** (kolom `agendas.is_completed`). Berlaku setelah migrasi `20261211000000_agenda_completed.sql` diterapkan; sebelum itu tombol tandai selesai menampilkan pesan error | Terapkan migrasi |
| ISU-02 | ~~Tombol aktif/nonaktif akun memanggil endpoint yang tidak ada~~ | **Diperbaiki**: `PATCH /api/users/status` (ban Supabase Auth). Pemblokiran di level database berlaku setelah migrasi `20261212000000_dashboard_role_respects_ban.sql` | Terapkan migrasi |
| ISU-03 | Status aspirasi di database `unread`, di dashboard `pending` | Sudah ditangani di tampilan; data lama tetap `unread` | Seragamkan nilai di database |
| ISU-04 | Migrasi RLS belum diterapkan; pendaftaran akun Supabase masih terbuka | Risiko akses data oleh akun asing | Lihat [urutan rollout](../security/SECURITY_REMEDIATION.md#5-urutan-rollout-wajib) |
| ISU-05 | Perlindungan brute-force login per instance serverless | Pembatasan bisa dilewati | CAPTCHA Supabase Auth / rate limit bersama |
| ISU-06 | Belum ada tes otomatis aplikasi (selain uji RLS) | Regresi bisa lolos | Tambahkan tes end-to-end untuk alur utama |
