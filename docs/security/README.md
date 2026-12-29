# Dokumentasi keamanan

Repo ini publik. Folder ini hanya memuat dokumen yang aman dibaca siapa pun: kontrol yang sudah berlaku, cara menguji, dan runbook umum. Laporan kerentanan ditangani lewat [kebijakan keamanan organisasi](https://github.com/PK-IMM-Kaizen/.github/blob/main/SECURITY.md), bukan lewat issue publik.

## Apa yang boleh publik

| Publik (folder ini) | Internal (tidak di-commit) |
|---|---|
| Kontrol yang sudah berlaku: RLS, policy Storage, header keamanan, rate limit, alur login | Daftar kelemahan yang **masih terbuka** beserta prioritasnya |
| Migrasi SQL dan rollback (keamanannya tidak bergantung pada kerahasiaan) | Risiko yang diterima beserta alasannya, sebelum ditutup |
| Hasil uji yang sudah lulus, cara menjalankan uji lokal | Status MFA/2FA akun, jumlah dan nama akun admin |
| Runbook umum (urutan penerapan, cara rollback) | Lokasi backup, file mapping, manifest objek Storage, data pendaftar |
| URL project Supabase dan anon key (memang ada di bundle browser) | Nama project/tim hosting, keputusan panitia yang belum final |

Dokumen internal disimpan di luar repo atau di `docs/internal/` (diabaikan Git lewat `.gitignore`). Setelah sebuah kelemahan ditutup dan diverifikasi di Production, ringkasan perbaikannya boleh dipindah ke folder ini.

Dokumen di folder ini sudah disesuaikan dengan aturan tersebut. Versi lama tetap ada di riwayat Git publik.

## Isi folder

| File | Isi |
|---|---|
| `SECURITY_AUDIT.md`, `SECURITY_TEST_REPORT.md`, `rls-test-output.txt` | Audit awal aplikasi dan hasil uji RLS |
| `SECURITY_REMEDIATION.md`, `SECURITY_REMEDIATION_2026-12-28.md` | Perbaikan aplikasi yang sudah diterapkan |
| `SECURITY_RECOMMENDATIONS.md` | Checklist konfigurasi dan rencana pemeliharaan |
| `SUPABASE_SECURITY_AUDIT.md` | Temuan Supabase yang sudah ditutup dan model akses yang berlaku |
| `DAD_ORPHAN_RECONCILIATION.md`, `DAD_STORAGE_RENAME_V1.md` | Prosedur pembersihan dan penamaan ulang file pendaftar DAD (skrip: `scripts/dad-orphan-delete.mjs`, `scripts/dad-rename-objects.mjs`) |

## Uji lokal

Semua uji berjalan di container Postgres sekali pakai tanpa jaringan dan tidak menyentuh Supabase Production:

```bash
npm test
bash supabase/tests/storage_v1/run.sh
```
