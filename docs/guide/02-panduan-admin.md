# 02 — Panduan Admin

Untuk pengurus yang punya akun dashboard dengan role **Admin** (Admin Bidang). Super Admin juga bisa memakai semua fitur di halaman ini; fitur tambahannya ada di [Panduan Super Admin](03-panduan-superadmin.md).

← [Kembali ke daftar panduan](README.md)

---

## 1. Mendapatkan akun

Akun **tidak bisa dibuat sendiri**. Minta Super Admin membuatkan akun dengan email Anda, lalu minta password awal secara langsung (jangan lewat grup).

## 2. Login

1. Buka `/login`.
2. Masukkan **email** dan **kata sandi**, lalu tekan tombol masuk.
3. Jika benar, Anda diarahkan ke **Dashboard**.

| Pesan | Arti / tindakan |
|---|---|
| "Email atau kata sandi tidak valid" | Periksa ketikan, Caps Lock, dan spasi. Akun yang belum diberi role dashboard juga mendapat pesan ini; hubungi Super Admin |
| "Akses Login Diblokir Sementara" | Sudah **3× salah**. Tunggu **5 menit** (hitung mundur tampil di layar), lalu coba lagi |
| "Terlalu banyak permintaan" | Terlalu sering mencoba dalam 1 menit; tunggu sebentar |
| Password benar tapi tetap gagal, padahal sebelumnya bisa | Akun Anda mungkin **dinonaktifkan** oleh Super Admin; hubungi Super Admin |

## 3. Mengenal dashboard

- **Sidebar kiri** berisi menu. Di HP, buka lewat tombol menu ☰. Sidebar bisa diciutkan dan mode layar penuh tersedia.
- Menu yang tampil tergantung role dan pengaturan Super Admin. Jika sebuah menu tidak ada atau muncul pesan akses dibatasi, halaman itu memang tidak diizinkan untuk role Anda.
- Hampir semua daftar punya **kolom pencarian**, **filter**, dan **paginasi** (Prev / Next di bawah tabel).
- Notifikasi berhasil/gagal muncul di pojok kanan atas.
- Penghapusan selalu meminta konfirmasi. **Data yang dihapus tidak bisa dikembalikan.**

### Halaman Dashboard (ringkasan)
Menampilkan jumlah berita terbit, draft, produk aktif, total produk, pengurus, dan alumni; 5 berita terbaru; serta riwayat aktivitas terakhir.

## 4. Kelola Berita

1. Buka **Kelola Berita**, lalu tekan **Input Berita**.
2. Pilih **sumber**:
   - **Berita Internal Kaizen**: tulis artikel dan unggah foto langsung;
   - **Sinkronisasi PWMU.CO**: tautkan berita dari PWMU (isi URL `https://pwmu.co/...`). Di website, kartu berita ini langsung membuka artikel di PWMU.CO; halaman detailnya hanya menampilkan **ringkasan** + tombol **Baca Selengkapnya di PWMU.CO**. Jadi isi kolom **Ringkasan** dengan baik.
3. Isi **judul** (wajib). **Slug** (alamat URL) dibuat otomatis dari judul.
4. Isi ringkasan, isi berita, kategori, penulis, dan tanggal rilis.
5. **Cover**: unggah gambar (PNG/JPG/WEBP) atau tempel URL gambar. Tambahkan **galeri** dengan **+ Tambah Foto**.
6. Pilih status:
   - **Draft (Simpan Sementara)**: belum terlihat publik;
   - **Terbit (Publish ke Web)**: langsung tampil di Beranda dan halaman Berita (muat ulang halamannya). Berita **Draft** tidak tampil; status bawaan formulir adalah Draft, jadi pastikan memilih **Terbit**.
7. Tekan **Simpan Berita**.

Untuk mengubah atau menghapus, gunakan ikon di kolom **Aksi**. Berita draft **tidak bisa** diakses publik, termasuk lewat URL langsung.

> 💡 **Agar berita mudah ditemukan di Google:** judul jelas 50–70 karakter, isi ringkasan, pasang gambar sampul, dan jangan ganti slug berita yang sudah terbit. Lihat [tips SEO](../technical/seo.md#4-tips-saat-menulis-berita-admin).

## 5. Agenda Kegiatan

1. Tekan **Tambah Agenda**.
2. Isi judul (cth. *Darul Arqam Dasar*), tanggal (cth. *31* atau *Coming Soon*), bulan (cth. *OKTOBER 2026*), waktu (cth. *08:00 - Selesai*), lokasi, dan URL gambar (opsional).
3. Tekan **Simpan Agenda**.
4. Gunakan filter **Semua / Aktif / Selesai** untuk menyaring daftar.

### Menandai agenda selesai
- Tekan tombol **Tandai Agenda Selesai** (ikon centang) pada agenda yang sudah lewat. Statusnya berubah menjadi **Selesai (Disembunyikan)**, dan agenda **tidak lagi tampil di Beranda** untuk semua pengunjung.
- Agenda tetap tersimpan di dashboard. Tekan **Tampilkan Kembali di Halaman Publik** (ikon putar balik) untuk mengaktifkannya lagi.
- Status ini tersimpan di database, jadi semua admin melihat status yang sama.
- Jika muncul pesan *"Kolom is_completed belum ada di database"*, berarti pembaruan database belum diterapkan. Hubungi developer/Super Admin.

## 6. Kepengurusan

1. Tekan tombol tambah, lalu isi nama lengkap (beserta gelar), jabatan (pilih atau tulis jabatan kustom), dan bidang/kelompok (BPH, Bidang, dll.).
2. Unggah **foto rasio 1:1** (JPG/PNG).
3. Tekan **Simpan Pengurus**.

Pengurus dengan jabatan Ketua Umum, Sekretaris Umum, dan Bendahara Umum otomatis tampil di Beranda.

## 7. Profil Bidang

Daftar bidang sudah tetap (*Struktur Bidang Paten*). Pilih bidang, ubah **deskripsi** dan **foto** (URL), lalu tekan **Simpan Perubahan**. Gunakan **Refresh Data** jika perubahan belum terlihat.

## 8. Data Alumni

1. Tambah alumni: nama (beserta gelar), angkatan (cth. *2018*), peran/profesi, prestasi/kontribusi, dan cerita singkat.
2. Unggah foto (disarankan 1:1, maks. **2 MB**).
3. Tekan **Simpan Alumni**.

## 9. Produk Ekowir (Kaizen Company)

1. Tambah produk: nama, deskripsi, harga (Rp), kategori, gambar.
2. Centang **Tersedia** agar tampil di katalog. Produk yang tidak tersedia disembunyikan dari publik.
3. Untuk **pre-order**: aktifkan opsi PO, lalu isi estimasi lama PO (cth. *7-14 Hari*) dan minimal DP (Rp).
4. Tekan **Simpan Produk**.

## 10. Pendaftar DAD

Halaman ini berisi **data pribadi**. Lihat aturan privasi di §12.

### Membuka / menutup pendaftaran
Gunakan pilihan **Buka Pendaftaran / Tutup Pendaftaran** di bagian atas. Perubahan langsung berlaku di halaman publik.

### Memverifikasi peserta
1. Cari peserta (nama, NIM, no. HP, prodi) atau filter status: **Menunggu**, **Terverifikasi**, **Ditolak**.
2. Tekan ikon **Detail & Verifikasi**.
3. Periksa data diri dan **Bukti Pembayaran** (klik untuk memperbesar). Pastikan nominal dan nama sesuai.
4. Ubah status di bagian **Verifikasi Kelayakan Peserta**.

### Fitur lain
| Tombol | Fungsi |
|---|---|
| **Lihat ID Card** | pratinjau dan cetak ID card peserta |
| **Ekspor CSV** | unduh tabel pendaftar (sesuai filter yang aktif) |
| Unduh data detail | ZIP berisi data peserta + file bukti pembayaran |
| **Cetak QR Code** | QR menuju halaman pendaftaran, untuk dicetak/disebar |
| **Hapus Data** | menghapus pendaftar secara permanen |

Link bukti pembayaran berlaku **1 jam**. Jika sudah kedaluwarsa (gambar tidak muncul, atau link di CSV tidak bisa dibuka), **muat ulang halaman**.

## 11. Kotak Aspirasi

1. Filter berdasarkan **kategori** atau **status**, atau cari nama/kata kunci.
2. Buka **Detail Aspirasi** untuk membaca pesan.
3. Di **Ubah Status Progres**, pilih **Menunggu**, **Diproses**, atau **Selesai**, lalu tulis **catatan** progres atau penyelesaian.
4. Hapus aspirasi yang berisi spam bila perlu.

Aspirasi baru dari publik otomatis berstatus **Menunggu**.

## 12. Aturan keamanan & privasi untuk admin

- **Jangan berbagi akun atau password.** Setiap pengurus memakai akunnya sendiri.
- Selalu **logout** (tombol **Keluar** di sidebar) setelah selesai, terutama di komputer bersama.
- Data pendaftar DAD (nomor HP, alamat, tanggal lahir, bukti transfer) **hanya untuk keperluan panitia**. Jangan disebar ke grup umum dan jangan di-screenshot ke media sosial.
- File ekspor CSV/ZIP: simpan di tempat aman, lalu hapus setelah tidak diperlukan.
- Jangan menempel script atau kode HTML ke judul/isi berita.
- Jika curiga akun Anda dipakai orang lain, segera hubungi Super Admin untuk mengganti password.

Masalah lain: [FAQ & Masalah Umum](04-faq-masalah-umum.md).
