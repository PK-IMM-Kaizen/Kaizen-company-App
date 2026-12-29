# Audit Keamanan Supabase — ringkasan temuan yang sudah ditutup

Audit read-only struktur database (katalog Postgres, policy, grant, fungsi, dan Security Advisor) dilakukan pada Desember 2026. Halaman ini hanya memuat temuan yang **sudah ditutup** beserta migrasi perbaikannya. Sesuai [aturan folder ini](README.md), temuan yang belum ditutup, kondisi konfigurasi Production, dan jumlah data tidak dicatat di repository publik.

ID di bawah dirujuk oleh komentar di `supabase/migrations/`.

| ID | Temuan | Perbaikan |
|---|---|---|
| S1 | Trigger `handle_new_user` mengisi role dashboard untuk setiap akun baru | Guard role di `20261228000000_profile_role_guard.sql`; trigger tidak lagi mengisi role di `20261228000200_harden_handle_new_user.sql` |
| S2 | Pendaftaran DAD bisa dikirim langsung lewat REST API walau ditutup | Insert dan upload anon dicabut; pendaftaran hanya lewat `/api/dad/register` (`20261228000100_dad_server_registration.sql`) |
| S3 | Bucket foto pendaftar DAD publik, nama file memuat nama pendaftar | `dad_photos` dijadikan privat (migrasi B); file lama dinamai ulang ke UUID ([DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md)) |
| S4 | `site_settings.value` bertipe boolean sehingga Pengaturan Web tidak bisa disimpan | `20261228000500_site_settings_jsonb.sql` |
| S5 | File DAD tanpa rujukan tersimpan di Storage | Prosedur rekonsiliasi ([DAD_ORPHAN_RECONCILIATION.md](DAD_ORPHAN_RECONCILIATION.md)) |
| S6 | `handle_new_user` SECURITY DEFINER tanpa `search_path` dan bisa dieksekusi `anon`/`authenticated` | `20261228000200_harden_handle_new_user.sql` |
| S7 | Policy Storage sisa template | `20261228000300_drop_template_storage_policy.sql` |
| S9 | Grant tabel berlebih (`TRUNCATE`, `TRIGGER`, `REFERENCES`, `MAINTAIN`) untuk `anon`/`authenticated` | `20261228000400_revoke_excess_table_grants.sql` |
| S10 | Kolom `profiles.superadmin` tidak dipakai | Dibiarkan; tidak berdampak ke akses |
| S11 | Riwayat migrasi tidak tercatat otomatis | Migrasi diterapkan manual dan dicatat oleh pemilik proyek |

## Model akses yang berlaku

- RLS aktif di semua tabel `public`.
- Baca publik: `agendas`, `alumni`, `divisions`, `pengurus`, `products`, `organization_profile`, `news` (hanya `published`), dan `site_settings` untuk key publik.
- Tulis publik hanya `aspirations` (insert dengan batas panjang). Pendaftaran DAD lewat server memakai service role.
- `profiles`: pengguna hanya membaca barisnya sendiri; perubahan role hanya lewat service role.
- Bucket DAD privat; dibaca lewat signed URL oleh admin yang berwenang (`private.can_manage_dad()`).

Rincian policy ada di migrasi. Cara menguji lokal: [README.md](README.md#uji-lokal).

## Metode audit

Semua pemeriksaan bersifat read-only:

- `pg_policies`, `pg_trigger`, `pg_proc`, `pg_class.relacl` dengan `aclexplode`;
- `storage.buckets`, `information_schema.columns`, `pg_indexes`;
- Security Advisor Supabase.

Query audit yang bisa dijalankan ulang ada di `supabase/audit/`.
