# 03 — Panduan Super Admin

Untuk pengurus dengan role **Super Admin**. Super Admin bisa memakai semua fitur [Admin](02-panduan-admin.md), ditambah tiga menu khusus: **Profil Organisasi**, **Pengguna & Akses**, dan **Pengaturan Web**.

← [Kembali ke daftar panduan](README.md)

---

## 1. Pengguna & Akses (akun pengurus)

### Membuat akun
1. Buka **Pengguna & Akses**.
2. Isi **Email Akun** (cth. `bidang@kaizen.id`) dan **password minimal 8 karakter**.
3. Pilih **Role Akses**:
   - **Admin Bidang (Akses Terbatas)**: mengelola konten operasional;
   - **Super Admin (Akses Penuh)**: semua fitur, termasuk menu ini.
4. Simpan. Akun langsung aktif tanpa verifikasi email.
5. Sampaikan password awal kepada pemilik akun secara pribadi, dan minta ia mengingatnya baik-baik.

### Mengubah role / reset password
Tekan ikon **Edit** pada akun → ubah role dan/atau isi password baru → simpan. Kosongkan kolom password jika tidak ingin mengubahnya.

### Menghapus akun
Tekan ikon **Hapus**, lalu konfirmasi. Lakukan ini untuk pengurus yang sudah demisioner atau tidak aktif.

Batasan pengaman:
- Anda **tidak bisa menghapus** atau **menonaktifkan** akun sendiri.
- Anda **tidak bisa menurunkan** role akun sendiri menjadi Admin.

### Menonaktifkan / mengaktifkan akun
Gunakan ini untuk mencabut akses sementara tanpa menghapus akun (misalnya pengurus cuti, atau akun dicurigai dipakai orang lain).
1. Tekan tombol status (**Aktif** / **Nonaktif**, ikon Power) pada akun.
2. Saat menonaktifkan, konfirmasi dengan **Ya, Nonaktifkan**.
3. Akun nonaktif **tidak bisa login**, dan sesi yang sedang terbuka langsung ditolak saat berpindah halaman.
4. Tekan tombol yang sama untuk mengaktifkannya kembali. Password dan role tetap seperti semula.

Anda tidak bisa menonaktifkan akun sendiri.

Prinsip pemberian akses:
- Berikan role **Super Admin** hanya kepada 1–2 orang (mis. Ketua Umum dan penanggung jawab IT).
- Tinjau daftar akun setiap pergantian kepengurusan.

## 2. Profil Organisasi

Ubah nama organisasi, singkatan, tahun berdiri, deskripsi, alamat sekretariat, email, Instagram (tanpa `@`), WhatsApp, dan **logo** (**Ubah Logo**). Tekan **Simpan Perubahan Profil**. Data ini tampil di halaman Kontak dan bagian lain website.

## 3. Pengaturan Web

Pengaturan berlaku **langsung tanpa perlu deploy ulang**. Halaman ini punya 4 tab; setelah mengubah apa pun, tekan **Simpan Pengaturan**.

### Tab "Akses Halaman Publik"
- Aktifkan/nonaktifkan setiap halaman publik (Beranda, Profil, Berita, Daftar DAD, Twibbon, dll.).
- Halaman yang dinonaktifkan menampilkan layar **maintenance** kepada pengunjung.
- **Maintenance global** menutup seluruh website publik sekaligus.
- Tombol cepat: **Aktifkan Semua** / **Tutup Semua**.
- **Batasan:** maintenance adalah *pemberitahuan tampilan*. Isi halaman tetap terkirim ke browser dan masih bisa dibaca lewat view-source atau mesin pencari. Jangan memakai maintenance untuk menyembunyikan informasi rahasia: hapus atau ubah status kontennya (mis. berita jadi draft). Pengecualian: pendaftaran DAD ikut **ditolak di server** bila halaman Pendaftaran DAD atau seluruh website sedang maintenance.

### Tab "Tampilan Maintenance"
Atur **judul** dan **pesan** yang muncul di layar maintenance.

### Tab "Akses Role Admin"
Pilih halaman dashboard mana yang boleh dibuka oleh role **Admin** (Pendaftar DAD, Aspirasi, Alumni, Berita, Agenda, Kepengurusan, Bidang, Ekowir). Tombol cepat: **Izinkan Semua** / **Batasi Semua**.
Pembatasan ini ditegakkan di server: admin yang membuka alamat halaman yang dibatasi dialihkan ke Dashboard. Untuk **Pendaftar DAD**, database juga menolak admin tersebut membaca, mengubah, menghapus data pendaftar, foto, dan bukti bayar, serta membuka/menutup pendaftaran.

> Pembatasan ini mengatur **menu** yang terlihat oleh admin. Hak akses data sebenarnya diatur di database (RLS), dan semua admin tetap punya hak yang sama atas data konten.

### Tab "Pengaturan Lainnya"
| Pengaturan | Fungsi |
|---|---|
| Tombol WhatsApp bantuan + nomor | Ditampilkan di layar maintenance. Format nomor: `62xxxxxxxxxx` |
| Pengumuman + teks | Banner di bagian atas semua halaman publik (cth. *"Pendaftaran DAD 2026 Gelombang 1 telah dibuka!"*) |
| Status pendaftaran DAD | Sama dengan tombol buka/tutup di halaman Pendaftar DAD |

### Contoh skenario
| Kebutuhan | Langkah |
|---|---|
| Menutup pendaftaran DAD sementara | Pengaturan Lainnya → status DAD = tutup **atau** nonaktifkan halaman Daftar DAD |
| Perbaikan besar website | Akses Halaman Publik → maintenance global → atur pesan → Simpan |
| Mengumumkan jadwal | Pengaturan Lainnya → aktifkan pengumuman → tulis teks → Simpan |

## 4. Tanggung jawab keamanan Super Admin

Super Admin juga bertanggung jawab atas pengaturan di **Supabase** dan **Vercel**. Lakukan hal berikut (detail teknis di [Rekomendasi Keamanan](../security/SECURITY_RECOMMENDATIONS.md)):

1. **Matikan pendaftaran akun publik** di Supabase → Authentication → Sign In / Providers → *Allow new users to sign up* = **off**. Akun pengurus tetap bisa dibuat lewat menu Pengguna & Akses.
2. Pastikan migrasi keamanan database sudah diterapkan (koordinasi dengan developer).
3. Jangan pernah membagikan **service-role key** Supabase. Key ini setara kunci utama seluruh database.
4. Tinjau daftar akun setiap 3 bulan dan setiap pergantian pengurus. Nonaktifkan atau hapus akun pengurus yang sudah tidak menjabat.
5. Hapus data pendaftar DAD dan bukti pembayaran setelah kegiatan selesai sesuai kebijakan organisasi (UU PDP).
6. Gunakan password yang kuat dan berbeda untuk akun Supabase, Vercel, dan dashboard.

Masalah lain: [FAQ & Masalah Umum](04-faq-masalah-umum.md).
