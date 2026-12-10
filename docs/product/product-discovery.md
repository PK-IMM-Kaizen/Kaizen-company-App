# Product Discovery — PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10 · Dokumen terkait: [PRD](PRD.md) · [SRS](SRS.md)

## 1. Latar belakang dan masalah

PK IMM Kaizen membutuhkan kanal digital terpusat untuk:

- publikasi profil, berita, struktur kepengurusan, bidang, alumni, dan kontak organisasi;
- pendaftaran Darul Arqam Dasar (DAD) secara online, termasuk pembayaran dan berkas;
- penyaluran aspirasi mahasiswa yang bisa dilacak tindak lanjutnya;
- pengelolaan konten oleh pengurus tanpa harus menyentuh kode;
- etalase unit usaha **Kaizen Company / Ekowir**;
- materi promosi kegiatan (twibbon DAD).

## 2. Persona

| Persona | Kebutuhan utama |
|---|---|
| **Pengunjung umum / mahasiswa** | Mengenal organisasi, membaca berita, melihat agenda dan kontak |
| **Calon peserta DAD** | Mendaftar online, membayar, mengunggah foto dan bukti bayar, mendapat ID card, membuat twibbon |
| **Penyampai aspirasi** | Mengirim kritik, saran, atau aduan (boleh anonim) |
| **Alumni** | Melihat jejaring alumni, menghubungi pengurus untuk pembaruan data |
| **Calon pembeli / klien Kaizen Company** | Melihat katalog dan memesan lewat WhatsApp |
| **Admin bidang (`admin`)** | Mengelola konten harian, memverifikasi DAD, menindaklanjuti aspirasi |
| **Super admin (`superadmin`)** | Semua tugas admin + profil organisasi, akun pengurus, pengaturan web dan maintenance |

## 3. Jobs-To-Be-Done

- Sebagai pengunjung, saya ingin melihat informasi organisasi terbaru agar memahami kegiatan IMM Kaizen.
- Sebagai calon peserta, saya ingin mendaftar DAD dari HP dalam sekali jalan (data diri → kampus → foto → pembayaran).
- Sebagai peserta, saya ingin mengunduh ID card dan membuat twibbon untuk dibagikan di media sosial.
- Sebagai mahasiswa, saya ingin mengirim aspirasi tanpa harus menyebut nama.
- Sebagai admin, saya ingin memverifikasi pendaftar beserta bukti bayarnya dan mengekspor datanya.
- Sebagai super admin, saya ingin menutup halaman tertentu (maintenance) atau memasang pengumuman tanpa deploy ulang.

## 4. Pain point dan solusinya

| Pain point | Solusi di produk |
|---|---|
| Informasi organisasi tersebar dan tidak real-time | Konten diambil langsung dari database Supabase |
| Pengelolaan konten manual | Dashboard CRUD per modul |
| Pendaftaran DAD lewat form/berkas manual | Form bertahap + upload foto dan bukti bayar + verifikasi di dashboard + ID card otomatis |
| Periode pendaftaran sulit dikontrol | Tombol buka/tutup pendaftaran DAD |
| Aspirasi sulit ditelusuri | Status (Menunggu/Diproses/Selesai) dan catatan admin |
| Situs perlu ditutup sementara saat perbaikan | Pengaturan maintenance global/per halaman dan pengumuman |

## 5. Tujuan dan indikator keberhasilan

| Tujuan | Indikator |
|---|---|
| Portal publik organisasi yang selalu mutakhir | Berita dan agenda diperbarui pengurus tanpa bantuan developer |
| Pendaftaran DAD sepenuhnya online | Semua peserta terdaftar lewat form, diverifikasi di dashboard |
| Aspirasi tertindaklanjuti | Aspirasi berstatus Selesai dengan catatan admin |
| Data pribadi peserta terlindungi | Data DAD dan bukti bayar hanya bisa diakses admin (lihat [audit keamanan](../security/SECURITY_AUDIT.md)) |

## 6. Value proposition

- **Satu platform** untuk publikasi, partisipasi publik, dan operasional internal.
- **Data-driven**: konten dikelola di database, bukan file statis.
- **Mobile-first** dan **aksi cepat** lewat WhatsApp untuk tindak lanjut.

## 7. User journey

```mermaid
flowchart TD
  A[Pengunjung buka website] --> B[Beranda / Profil / Berita / Bidang / Kepengurusan / Alumni / Kontak]
  A --> C[Form DAD 4 langkah] --> C2[ID card + grup WhatsApp] --> C3[Twibbon]
  A --> D[Form Aspirasi]
  A --> E[Kaizen Company] --> E2[Pesan via WhatsApp]
  C --> F[(dad_registrations + storage)]
  D --> G[(aspirations)]
  H[Pengurus login] --> I[Dashboard]
  I --> J[Kelola konten]
  I --> K[Verifikasi DAD + ekspor]
  I --> L[Tindak lanjut aspirasi]
  I --> M[Super admin: akun, organisasi, pengaturan web]
```

## 8. Risiko dan status

| Risiko | Status per 2026-12-10 |
|---|---|
| Otorisasi dashboard hanya di sisi browser | Diperkuat: cek role di server (proxy & API). Kontrol utama tetap RLS — migrasi menunggu diterapkan |
| Pendaftaran akun Supabase terbuka untuk publik | **Terbuka** — perlu dimatikan oleh super admin di Supabase |
| Bukti pembayaran bisa diakses publik | Diperbaiki di kode; bucket privat menunggu migrasi |
| `/api/users` tanpa guard autentikasi | **Sudah diperbaiki** (hanya superadmin) |
| Status aspirasi tidak konsisten (`unread` vs `pending`) | Diperbaiki di tampilan: dashboard kini menampilkan `unread` sebagai Menunggu. Nilai di database tetap `unread` sampai diubah admin |
| Tombol nonaktifkan akun memanggil endpoint yang tidak ada | Diperbaiki (`PATCH /api/users/status`); pemblokiran di database berlaku setelah migrasi |
| Status "agenda selesai" hanya tersimpan di browser admin | Diperbaiki di kode (kolom `agendas.is_completed`); berlaku setelah migrasi diterapkan |

## 9. Pertanyaan terbuka

- Skema final, constraint, dan index tabel di Supabase — perlu dikonfirmasi lewat [query audit](../../supabase/audit/01_inspect_current_security.sql).
- Nilai status aspirasi yang baku (`unread` atau `pending`).
- Masa simpan data pendaftar DAD setelah kegiatan selesai (UU PDP No. 27/2022).
