# S5 — Rekonsiliasi file DAD tanpa rujukan

Status 29 Des 2026: **57 objek (B-admin 45, B-anon 9, C 3) sudah dihapus dan terverifikasi (§6).** 14 objek kelas A dipertahankan.

Sumber data: MCP read-only. Dokumen ini hanya memuat angka, tanpa nama pendaftar. Daftar lengkap bisa dilihat panitia lewat query §3.

## 1. Metode

- **Dirujuk.** Sebuah objek dianggap dirujuk bila namanya sama dengan `foto_url` (setelah prefix URL publik lama dibuang) atau dengan `bukti_pembayaran_path` milik suatu baris `dad_registrations`.
- **Slug.** Slug adalah bagian nama objek di antara timestamp dan ekstensi. Slug dipakai hanya untuk mengelompokkan objek, bukan untuk menyimpulkan identitas orang.
- **Pengunggah.** Pengunggah dilihat dari `storage.objects.owner`. Nilai `null` berarti anon, yaitu form publik lama. Selain itu, owner dicocokkan dengan role di `profiles`.

## 2. Hasil: 71 file (44 foto, 27 bukti)

| Kelas | Arti | Foto | Bukti | Slug | Pengunggah | Rekomendasi |
|---|---|---|---|---|---|---|
| **A, teridentifikasi** | Slug sama dengan pendaftar yang sudah terdaftar. Kemungkinan unggahan ulang sebelum form berhasil | 7 | 7 | 6 | anon | Hapus setelah panitia mengonfirmasi. Data pendaftarnya sudah lengkap di baris yang dirujuk |
| **B-admin, teridentifikasi** | Pasangan foto dan bukti tanpa baris DB, diunggah akun superadmin | 28 | 17 | 5 | superadmin | Hampir pasti uji coba. Hapus setelah superadmin mengonfirmasi |
| **B-anon, perlu konfirmasi panitia** | Pasangan foto dan bukti tanpa baris DB, diunggah dari form publik | 6 | 3 | 3 | anon | **Mungkin calon peserta yang pendaftarannya gagal tersimpan.** Panitia mencocokkan dengan daftar peserta atau menghubungi orangnya sebelum file dihapus |
| **C, tidak teridentifikasi** | Foto tanpa pasangan dan tanpa baris DB | 3 | 0 | 1 | anon | Sama dengan B-anon |
| **Jumlah** | | **44** | **27** | | | |

Semua file dibuat antara 9 Nov dan 1 Des 2026, sebelum form diganti ke API server.

Kelas B-anon dan C dibuat 9–12 Nov. Itu sebelum pendaftar pertama yang tersimpan (13 Nov), jadi mungkin juga uji coba saat peluncuran. Kelas B-admin dibuat 11–16 Nov.

## 3. Query untuk panitia (SQL Editor, read-only, menampilkan nama)

```sql
with r as (
    select nullif(split_part(regexp_replace(coalesce(foto_url, ''), '^.*/object/(public|sign|authenticated)/dad_photos/', ''), '?', 1), '') foto,
           bukti_pembayaran_path bukti
    from public.dad_registrations),
o as (
    select o.bucket_id, o.name, o.created_at, o.owner,
           exists (select 1 from r where (o.bucket_id = 'dad_photos' and r.foto = o.name)
                                      or (o.bucket_id = 'dad_payments' and r.bukti = o.name)) referenced,
           substring(o.name from '^[0-9]{13}-(.*)\.[a-z0-9]+$') slug
    from storage.objects o where o.bucket_id in ('dad_photos', 'dad_payments'))
select case
         when exists (select 1 from o o2 where o2.referenced and o2.slug = o.slug) then 'A'
         when exists (select 1 from o o2 where o2.bucket_id <> o.bucket_id and not o2.referenced and o2.slug = o.slug)
           then case when o.owner is null then 'B-anon' else 'B-admin' end
         else 'C' end kelas,
       bucket_id, name, created_at
from o where not referenced order by 1, slug, bucket_id, created_at;
```

## 4. Keputusan yang dibutuhkan

| # | Pertanyaan | Pemilik keputusan |
|---|---|---|
| 1 | Boleh menghapus kelas A (14 file)? | Panitia DAD |
| 2 | Boleh menghapus kelas B-admin (45 file)? | Superadmin |
| 3 | Kelas B-anon (3 orang) dan C (1 orang): hubungi dulu atau langsung hapus? | Panitia DAD |

### 4.1 Keputusan pemilik proyek (29 Des 2026)

| Kelas | Objek | Keputusan |
|---|---|---|
| A | 14 | **Dipertahankan** untuk sementara |
| B-admin | 45 | Dihapus setelah verifikasi |
| B-anon | 9 (3 slug) | Dihapus setelah verifikasi. Persetujuan awal menyebut "3 file", karena laporan sebelumnya menyebut jumlah slug; jumlah objeknya 9 |
| C | 3 (1 slug) | Dihapus setelah verifikasi. Persetujuan awal menyebut "1 file" dengan alasan yang sama; jumlah objeknya 3 |

**Bukti tambahan identitas (tanpa PII).** Ukuran file 50760, 41661, 2709123, dan 101602 byte berulang di B-admin, B-anon, dan C. Satu slug muncul di B-admin dan B-anon sekaligus. Artinya sebagian besar B-anon dan C adalah file uji yang sama, diunggah tanpa login.

### 4.2 Verifikasi dan backup (29 Des 2026, baca saja)

- **Manifest:** `supabase/audit/s5_orphan_manifest_2026-12-29.json`. Isinya ID objek, bucket, kelas, ukuran, dan mime; tanpa nama objek.
- **`verify` B-admin,B-anon,C** (`scripts/dad-orphan-delete.mjs`, service role, hanya membaca): 57 objek {B-admin 45, B-anon 9, C 3}. Semua ID ada, ukuran sama dengan manifest, dan tidak satu pun dirujuk `dad_registrations`.
- **`verify A`** ditolak skrip: "kelas A tidak boleh dihapus".
- **`backup`:** 57 file + `index.json`, 16.513.127 byte. sha256 dan ukuran semua file cocok. Disimpan di luar repo: `%USERPROFILE%\kaizen-remediasi-2026-12-29\s5-backup`. Folder ini memuat data pribadi; hapus setelah masa simpan yang disepakati.
- **Tidak bertentangan dengan V1:** irisan 57 target S5 dengan 84 path lama di mapping V1 adalah 0, dan dengan 84 path baru juga 0.
- **Uji skrip S5:** `bash supabase/tests/storage_v1/run.sh` 9/9 ke Storage API lokal. Yang diuji: kelas A ditolak; objek yang dirujuk ditolak walaupun salah kelas di manifest; ukuran berubah ditolak; counts tidak cocok ditolak; backup rusak menghentikan delete; delete tidak menyentuh file pendaftar; restore mengembalikan nama dan isi yang identik.

## 5. Cara menghapus (setelah keputusan; tidak bisa dibatalkan)

Dengan skrip (dianjurkan). Skrip memverifikasi ulang dan menolak bila backup tidak cocok:

```
node scripts/dad-orphan-delete.mjs delete --manifest supabase/audit/s5_orphan_manifest_2026-12-29.json --classes B-admin,B-anon,C --dir "%USERPROFILE%\kaizen-remediasi-2026-12-29\s5-backup"
```

Hasil yang diharapkan: `dihapus: 57; semua file pendaftar masih ada`. Lalu cek lewat MCP: `dad_photos` 86 → 49, `dad_payments` 69 → 49, 42 baris tetap. Pemulihan: `restore --dir <folder>`.

Cara manual:

1. Unduh dulu file yang akan dihapus kalau panitia ingin menyimpan arsip.
2. Hapus lewat Dashboard → Storage per file, atau lewat Storage API dengan service role.
3. Jangan pakai `delete from storage.objects`. Cara itu menghapus metadata tanpa menghapus file fisiknya.
4. Verifikasi dengan MCP read-only: jumlah objek berkurang tepat sebanyak yang disetujui, dan 84 objek yang dirujuk tetap ada.

Lakukan S5 sebelum V1 ([DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md)). Dengan begitu, hanya 84 objek yang dirujuk yang tersisa untuk di-rename.

## 6. Hasil penghapusan (29 Des 2026)

Dijalankan setelah persetujuan pemilik proyek untuk tepat 57 objek. Perintahnya seperti di §5; tidak ada tindakan produksi lain.

| Pemeriksaan | Sebelum | Sesudah |
|---|---|---|
| Manifest: target, unik, irisan dengan kelas A | 57 (45/9/3), 71 ID unik, irisan 0 | — |
| Backup: ID sama dengan target; sha256 dan ukuran salah | sama; 0 | — |
| `verify` skrip | 57 terverifikasi, tidak dirujuk | — |
| `verify` dengan kelas A | ditolak: "kelas A tidak boleh dihapus" | — |
| Target ada di `storage.objects` (MCP) | 57 | **0** |
| Target dirujuk `dad_registrations` | 0 | — |
| Objek kelas A ada | 14 | **14** |
| Foto pendaftar ada / bukti pendaftar ada | 42 / 42 | **42 / 42** |
| `dad_registrations` (pending) | 42 (42) | 42 (42) |
| Objek `dad_photos` / `dad_payments` | 86 / 69 | **49 / 49** (42 dirujuk + 7 kelas A per bucket) |
| Objek lain yang tidak terduga | — | 0 |
| `site_settings` | `is_dad_open=false` | `is_dad_open=false` |
| Keluaran skrip | — | `dihapus: 57; semua file pendaftar masih ada` (exit 0) |

**Penghapusan di luar manifest tidak mungkin terjadi.** Skrip hanya menghapus objek yang ID-nya ada di manifest untuk kelas yang diminta, yang ukurannya sama, tidak dirujuk pendaftar, dan punya backup dengan sha256 cocok. Kelas A ditolak. Daftar penghapusan dibangun dari hasil pencocokan itu, bukan dari isi bucket (uji lokal 9/9).

**Pemulihan:** `node scripts/dad-orphan-delete.mjs restore --dir "%USERPROFILE%\kaizen-remediasi-2026-12-29\s5-backup"`. Restore mengunggah ulang ke nama asli dengan ID objek baru.
