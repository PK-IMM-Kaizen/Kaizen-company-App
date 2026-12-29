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

Dokumen lama di folder ini ditulis sebelum aturan ini ada. Riwayat Git tetap publik, jadi memindahkannya sekarang tidak menarik isinya kembali.

## Isi folder

| File | Isi |
|---|---|
| `SECURITY_AUDIT.md`, `SECURITY_TEST_REPORT.md`, `rls-test-output.txt` | Audit awal aplikasi dan hasil uji RLS |
| `SECURITY_REMEDIATION.md`, `SECURITY_REMEDIATION_2026-12-28.md`, `SECURITY_RECOMMENDATIONS.md` | Perbaikan aplikasi dan rekomendasi |
| `SUPABASE_SECURITY_AUDIT.md`, `SUPABASE_REMEDIATION_PLAN.md`, `PRODUCTION_RUNBOOK_POST_B.md` | Audit dan migrasi Supabase |
| `DAD_ORPHAN_RECONCILIATION.md`, `DAD_STORAGE_RENAME_V1.md` | Pembersihan dan penamaan ulang file pendaftar DAD (skrip: `scripts/dad-rename-objects.mjs`) |

## Uji lokal

Semua uji berjalan di container Postgres sekali pakai tanpa jaringan dan tidak menyentuh Supabase Production:

```bash
npm test
bash supabase/tests/storage_v1/run.sh
```
