# Desain Database — PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10
> Kolom disusun dari pemakaian di kode (`src/`). Tipe data, constraint, dan index **belum dikonfirmasi** dengan database produksi; jalankan [query audit](../../supabase/audit/01_inspect_current_security.sql) (bagian 6 dan 10) untuk memastikan.

## 1. Teknologi
- **Supabase Postgres**: diakses lewat PostgREST (`@supabase/supabase-js`).
- **Supabase Storage**: file gambar dan bukti pembayaran.
- **Supabase Auth**: tabel `auth.users`, dihubungkan ke `public.profiles`.
- **Migrasi**: `supabase/migrations/`: `20261210000000_security_hardening.sql` (RLS + storage), `20261211000000_agenda_completed.sql` (kolom `agendas.is_completed`), dan `20261212000000_dashboard_role_respects_ban.sql` (akun yang di-ban kehilangan hak admin di RLS). Tabel lain dibuat lewat dashboard Supabase sebelum repo memakai migrasi.

## 2. Diagram relasi

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "id"
  PROFILES ||--o{ SYSTEM_LOGS : "aktivitas (via email/nama)"
  DAD_REGISTRATIONS ||--o| STORAGE_DAD_PHOTOS : "foto_url"
  DAD_REGISTRATIONS ||--o| STORAGE_DAD_PAYMENTS : "bukti_pembayaran_path"
  NEWS ||--o{ STORAGE_NEWS_IMAGES : "cover, gallery"
```

Relasi antar-tabel konten tidak memakai foreign key; `pengurus.division` dicocokkan dengan nama bidang sebagai teks.

## 3. Tabel

### 3.1 `profiles` — role akun dashboard
| Kolom | Tipe (inferensi) | Keterangan |
|---|---|---|
| `id` | uuid, PK | = `auth.users.id` |
| `email` | text | |
| `role` | text | `admin` / `superadmin` (dinormalisasi lowercase + trim) |
| `is_active` | boolean | salinan status aktif untuk tampilan. Sumber kebenaran: ban di `auth.users.banned_until` (diatur `PATCH /api/users/status`) |

Baris dibuat otomatis saat akun Auth dibuat (diduga lewat trigger — konfirmasi dengan query audit 6), lalu role di-update oleh `/api/users`.

### 3.2 `news` — berita
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | integer, PK | berurutan |
| `title` | text | wajib |
| `slug` | text | dibuat otomatis dari judul, dipakai di URL |
| `excerpt`, `content` | text | |
| `category`, `author` | text | |
| `date`, `publish_date` | text | tanggal tampil / tanggal rilis |
| `cover` | text (URL) | |
| `gallery` | array/JSON URL | |
| `status` | text | `draft` / `published` |
| `news_type` | text | `internal` / `pwmu` |
| `pwmu_url` | text (URL) | wajib jika `pwmu` |
| `created_at`, `updated_at` | timestamptz | |

### 3.3 `agendas`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid/text | |
| `title`, `location`, `time` | text | |
| `date` | text | contoh `31` atau `Coming Soon` |
| `month` | text | contoh `OKTOBER 2026` |
| `image_url` | text | opsional |
| `is_completed` | boolean, not null, default `false` | `true` = agenda selesai, disembunyikan dari beranda. Ditambahkan oleh migrasi `20261211000000_agenda_completed.sql` |
| `created_at` | timestamptz | |

### 3.4 `pengurus`
`id`, `name`, `position`, `division`, `is_leader` (boolean), `photo`, `created_at`.

### 3.5 `divisions` — profil bidang
`id`, `name`, `description`, `color`, `photo`, `created_at`. Daftar bidang tetap; dashboard hanya mengubah `description` dan `photo`.

### 3.6 `alumni`
`id`, `name`, `batch` (angkatan), `role` (peran/profesi), `achievement`, `bio`, `photo`, `created_at`.

### 3.7 `products` — Kaizen Company / Ekowir
`id`, `name`, `description`, `price` (numeric), `category`, `available` (boolean), `image`, `is_preorder` (boolean), `po_duration` (text), `dp_amount` (numeric), `created_at`.

### 3.8 `aspirations`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | integer/uuid | |
| `nama` | text | `Anonim` jika kosong |
| `kategori`, `pesan` | text | wajib |
| `status` | text | publik menyimpan `unread`; admin memakai `pending` / `process` / `resolved` (dashboard menampilkan `unread` sebagai Menunggu) |
| `admin_note` | text | catatan tindak lanjut |
| `created_at` | timestamptz | |

### 3.9 `dad_registrations` — data pribadi, hanya admin
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid | |
| `nama_lengkap`, `nomor_hp`, `nim`, `prodi`, `asal`, `alamat_sekarang` | text | |
| `tempat_tanggal_lahir` | text | format `Kota, 1 Januari 2005` |
| `foto_url` | text | URL publik di bucket `dad_photos` |
| `bukti_pembayaran_path` | text | nama objek di bucket privat `dad_payments` |
| `status` | text, not null, default `pending`, check `pending`/`verified`/`rejected` | hasil verifikasi admin. Ditambahkan oleh migrasi `20261210000000_security_hardening.sql` (sebelumnya tidak ada di produksi) |
| `status_pembayaran` | text | kolom lama, **tidak dipakai** kode |
| `created_at` | timestamptz | |

Data lama mungkin masih memakai kolom `tempat_lahir`, `tanggal_lahir`, `domisili`, `asal_komisariat` (dashboard masih membacanya untuk kompatibilitas).

### 3.10 `site_settings` — key/value
| `key` | `value` | Dibaca | Diubah |
|---|---|---|---|
| `is_dad_open` | boolean | publik | admin, superadmin |
| `web_settings` | JSON (lihat [arsitektur §5](architecture.md#5-pengaturan-web-runtime)) | publik | superadmin |

### 3.11 `organization_profile` — satu baris (`id = 1`)
`id`, `name`, `short_name`, `founded`, `description`, `address`, `email`, `instagram`, `whatsapp`, `logo_url`, `updated_at`.

### 3.12 `system_logs` — log aktivitas
`id`, `admin_name`, `user_email`, `action`, `target`, `type`, `module`, `details`, `created_at`. Hanya bisa ditambah dan dibaca; tidak bisa diubah atau dihapus lewat API.

## 4. Hak akses (RLS)

Ringkasan dari `supabase/migrations/20261210000000_security_hardening.sql` (**belum diterapkan di produksi**):

| Tabel | Publik (anon) | Akun tanpa role | admin | superadmin |
|---|---|---|---|---|
| `news` | baca yang `published` | sama | CRUD | CRUD |
| `agendas`, `pengurus`, `divisions`, `alumni`, `products` | baca | baca | CRUD | CRUD |
| `aspirations` | insert (`unread`, tanpa catatan) | sama | baca/ubah/hapus | sama |
| `dad_registrations` | insert (`pending`) | sama | baca/ubah/hapus | sama |
| `site_settings` | baca 2 key publik | sama | + ubah `is_dad_open` | semua |
| `organization_profile` | baca | baca | baca | tulis |
| `system_logs` | – | – | baca + tambah | baca + tambah |
| `profiles` | – | baca diri sendiri | baca diri sendiri | baca diri sendiri |

Fungsi bantu: `private.dashboard_role()`, `private.is_admin()`, `private.is_superadmin()` (SECURITY DEFINER, `search_path = ''`). Setelah migrasi `20261212…`, `dashboard_role()` mengembalikan null untuk akun yang sedang di-ban, sehingga akun nonaktif diperlakukan seperti akun tanpa role.

## 5. Storage

| Bucket | Publik | Isi | Upload oleh | Batas |
|---|---|---|---|---|
| `news_images` | ya | cover + galeri berita | admin | – |
| `alumni_photos` | ya | foto alumni | admin | – |
| `pengurus_photos` | ya | foto pengurus | admin | – |
| `ekowir_images` | ya | gambar produk | admin | – |
| `organization-assets` | ya | logo (`logos/`) | superadmin (upsert) | – |
| `dad_photos` | ya | foto peserta (dipakai ID card) | publik (insert saja) | 10 MB, gambar |
| `dad_payments` | **tidak** (setelah migrasi) | bukti bayar | publik (insert saja) | 5 MB, gambar/PDF |

Nama file upload DAD: `<uuid>.<ext>`. Admin melihat bukti bayar lewat signed URL berlaku 1 jam.

## 6. Pengujian
Matriks akses di atas diuji otomatis: `bash supabase/tests/rls/run.sh` (Docker). Lihat [laporan pengujian](../security/SECURITY_TEST_REPORT.md).
