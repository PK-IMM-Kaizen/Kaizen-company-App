# PRD (Product Requirements Document) — PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10 · Dokumen terkait: [Product Discovery](product-discovery.md) · [SRS](SRS.md) · [Panduan](../guide/README.md)

## 1. Ringkasan produk

Aplikasi web PK IMM Kaizen yang terdiri dari:

- **website publik** organisasi (profil, berita, agenda, kepengurusan, bidang, alumni, kontak);
- **layanan publik**: pendaftaran DAD, kotak aspirasi, twibbon, katalog Kaizen Company;
- **dashboard admin** berbasis role (`admin`, `superadmin`);
- **pengaturan web** tanpa deploy ulang (maintenance, pengumuman, hak akses halaman).

Dibangun dengan Next.js 16 (App Router) dan Supabase (Auth, Postgres, Storage), di-hosting di Vercel.

## 2. Tujuan

1. Menyediakan kanal informasi resmi organisasi.
2. Mempermudah pengurus mengelola konten tanpa developer.
3. Menyediakan kanal partisipasi publik (DAD dan aspirasi) yang aman bagi data pribadi.
4. Mendukung promosi dan pemesanan produk unit usaha.

## 3. Scope

### 3.1 Termasuk (sudah terimplementasi)

- Halaman publik: Beranda, Profil, Berita (daftar + detail), Kepengurusan, Bidang, Alumni, Kontak, Aspirasi, Daftar DAD, Twibbon, Kaizen Company.
- Dashboard: ringkasan, Pendaftar DAD, Aspirasi, Alumni, Berita, Agenda, Kepengurusan, Bidang, Produk Ekowir, Profil Organisasi*, Pengguna & Akses*, Pengaturan Web* (*superadmin).
- Login admin dengan pembatasan percobaan (3× gagal → kunci 5 menit).
- API internal: `/api/auth/login`, `/api/users`.
- Upload gambar ke Supabase Storage.
- SEO: metadata, Open Graph image, `robots.txt`, `sitemap.xml`, JSON-LD.

### 3.2 Tidak termasuk

- Payment gateway (pembayaran DAD lewat transfer manual + upload bukti; produk lewat WhatsApp).
- Pendaftaran akun mandiri oleh publik (akun pengurus dibuat oleh superadmin).
- Notifikasi email/WhatsApp otomatis.
- Aplikasi mobile native.

## 4. Kebutuhan fungsional

| ID | Kebutuhan | Prioritas | Lokasi kode |
|---|---|---|---|
| FR-01 | Pengunjung melihat beranda (agenda aktif, 3 berita terbaru, BPH, video profil) | High | `src/app/(public)/page.tsx` |
| FR-02 | Pengunjung melihat daftar berita terbit (kategori, pencarian) dan detailnya | High | `src/app/(public)/berita/*` |
| FR-03 | Pengunjung melihat kepengurusan per bidang, profil bidang, alumni, profil, kontak | High | `src/app/(public)/*` |
| FR-04 | Pengunjung mengirim aspirasi (nama opsional/anonim, kategori, pesan) | High | `src/app/(public)/aspirasi/page.tsx` |
| FR-05 | Calon peserta mendaftar DAD dalam 4 langkah (data diri, kampus, foto, pembayaran) saat pendaftaran dibuka | High | `src/app/(public)/daftar-dad/*` |
| FR-06 | Setelah daftar, peserta mendapat ID card (unduh) dan tautan grup WhatsApp | Medium | `SuccessScreen.tsx`, `IdCardResult.tsx` |
| FR-07 | Pengunjung membuat twibbon video DAD dan menyalin caption | Medium | `src/app/twibbon/page.tsx` |
| FR-08 | Pengunjung melihat katalog produk dan memesan lewat WhatsApp | Medium | `src/app/kaizen-company/page.tsx` |
| FR-09 | Pengurus login; akun tanpa role dashboard ditolak; dikunci 5 menit setelah 3× gagal | High | `src/app/login`, `src/app/api/auth/login` |
| FR-10 | Admin melihat ringkasan statistik dan aktivitas terbaru | Medium | `dashboard/page.tsx` |
| FR-11 | Admin mengelola berita (internal / PWMU.CO, draft / terbit, cover, galeri) | High | `dashboard/berita` |
| FR-12 | Admin mengelola agenda dan menandai agenda selesai | Medium | `dashboard/agenda` |
| FR-13 | Admin mengelola pengurus, alumni, profil bidang, produk Ekowir | High | `dashboard/{kepengurusan,alumni,bidang,ekowir}` |
| FR-14 | Admin membuka/menutup pendaftaran DAD, memverifikasi/menolak, melihat bukti bayar, mencetak ID card, ekspor CSV/ZIP | High | `dashboard/daftar-dad` |
| FR-15 | Admin menindaklanjuti aspirasi (status + catatan) | High | `dashboard/aspirasi` |
| FR-16 | Superadmin mengelola profil organisasi (termasuk logo) | Medium | `dashboard/organisasi` |
| FR-17 | Superadmin membuat, mengubah role/password, menonaktifkan/mengaktifkan, dan menghapus akun pengurus | High | `dashboard/users`, `api/users`, `api/users/status` |
| FR-18 | Superadmin mengatur maintenance (global/per halaman), pesan maintenance, WhatsApp bantuan, pengumuman, dan halaman dashboard yang boleh diakses admin | High | `dashboard/pengaturan-web`, `MaintenanceGuard.tsx` |
| FR-19 | Daftar data di dashboard memakai paginasi dan pencarian | Medium | `PaginationBar.tsx` |

Rincian perilaku tiap kebutuhan ada di [SRS](SRS.md).

## 5. Kebutuhan non-fungsional

| ID | Kebutuhan |
|---|---|
| NFR-01 Keamanan | Otorisasi ditegakkan di server/database, bukan hanya di UI. Data DAD, aspirasi, dan log hanya untuk admin. Lihat [dokumen keamanan](../security/SECURITY_AUDIT.md) |
| NFR-02 Privasi | Data pribadi peserta DAD dan bukti pembayaran tidak boleh bisa diakses publik |
| NFR-03 UX | Mobile-first, form bertahap dengan validasi per langkah |
| NFR-04 SEO | Metadata per halaman, sitemap, robots, Open Graph, JSON-LD |
| NFR-05 Ketersediaan | Mode maintenance tanpa deploy ulang |
| NFR-06 Maintainability | Route dipisah per domain (`(public)`, `(admin)`, `api`) |

## 6. User story

- Sebagai calon peserta, saya ingin mendaftar DAD dan langsung mendapat ID card agar tidak perlu menunggu panitia.
- Sebagai mahasiswa, saya ingin mengirim aspirasi secara anonim.
- Sebagai admin, saya ingin melihat bukti bayar dan memverifikasi pendaftar dalam satu layar.
- Sebagai admin, saya ingin mengekspor data pendaftar ke CSV/ZIP untuk panitia.
- Sebagai super admin, saya ingin menutup halaman DAD sementara dengan pesan maintenance.
- Sebagai pengunjung, saya ingin memesan produk Kaizen Company lewat WhatsApp.

## 7. Kriteria penerimaan (contoh)

1. **Pendaftaran DAD**
   - Jika `is_dad_open = false`, form tertutup overlay dan tidak bisa dikirim.
   - Foto maks. 10 MB (gambar), bukti bayar maks. 5 MB (gambar/PDF).
   - Submit sukses menyimpan data ke `dad_registrations` berstatus `pending` dan menampilkan ID card.
2. **Aspirasi** — kategori dan pesan wajib; data tersimpan berstatus `unread`.
3. **Berita** — hanya berita `published` tampil di publik (termasuk akses langsung lewat URL).
4. **Login** — 3× gagal mengunci login 5 menit; akun tanpa role `admin`/`superadmin` ditolak.
5. **Pengguna & Akses** — hanya superadmin yang bisa memanggil `/api/users`; superadmin tidak bisa menghapus atau menurunkan role akunnya sendiri.

## 8. Aturan bisnis

- Pendaftaran DAD dikontrol `site_settings.is_dad_open`.
- Biaya DAD 2026: Rp85.000 (konfigurasi di `src/app/(public)/daftar-dad/Payment.tsx`).
- Admin hanya boleh mengubah `is_dad_open`; pengaturan web lain hanya superadmin.
- Akun nonaktif (di-ban) tidak bisa login atau mengakses data sampai diaktifkan kembali.
- Berita publik hanya `status = 'published'`.
- Produk preorder memiliki `is_preorder`, `po_duration`, `dp_amount`.

## 9. Prioritas

- **Must have**: konten publik, DAD, aspirasi, login, CRUD konten, keamanan data.
- **Should have**: pengaturan web/maintenance, ekspor DAD, statistik dashboard, twibbon.
- **Could have**: notifikasi otomatis, CAPTCHA form publik, MFA admin, log audit berbasis trigger.

## 10. Isu yang diketahui

Lihat [SRS §8](SRS.md#8-keterbatasan-dan-isu-yang-diketahui).
