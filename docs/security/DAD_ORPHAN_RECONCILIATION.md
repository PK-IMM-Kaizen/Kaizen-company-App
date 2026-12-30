# S5 — Rekonsiliasi file DAD tanpa rujukan

Prosedur untuk menemukan dan menghapus file di bucket `dad_photos` dan `dad_payments` yang tidak dirujuk baris `dad_registrations` mana pun. Skrip: `scripts/dad-orphan-delete.mjs`. Jumlah objek, keputusan per kelas, dan lokasi backup dicatat secara internal, tidak di repository publik.

## 1. Metode

- **Dirujuk.** Sebuah objek dianggap dirujuk bila namanya sama dengan `foto_url` (setelah prefix URL lama dibuang) atau dengan `bukti_pembayaran_path` milik suatu baris `dad_registrations`.
- **Slug.** Bagian nama objek lama di antara timestamp dan ekstensi. Slug hanya dipakai untuk mengelompokkan objek, bukan untuk menyimpulkan identitas orang.
- **Pengunggah.** Dilihat dari `storage.objects.owner`. Nilai `null` berarti anon (form publik lama).

## 2. Kelas

| Kelas | Arti | Tindakan |
|---|---|---|
| **A** | Slug sama dengan pendaftar yang sudah terdaftar; kemungkinan unggahan ulang | Hanya dengan keputusan panitia. Skrip menolak kelas ini |
| **B-admin** | Pasangan foto dan bukti tanpa baris DB, diunggah akun dashboard | Kemungkinan uji coba; konfirmasi superadmin |
| **B-anon** | Pasangan foto dan bukti tanpa baris DB, dari form publik | Mungkin pendaftaran yang gagal tersimpan; konfirmasi panitia |
| **C** | Foto tanpa pasangan dan tanpa baris DB | Sama dengan B-anon |

## 3. Query klasifikasi (SQL Editor, read-only, menampilkan nama objek)

Hasil query memuat nama objek lama yang bisa berisi nama pendaftar. Jalankan hanya oleh panitia yang berwenang, dan jangan menyimpan hasilnya di repository.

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

## 4. Skrip

| Mode | Menulis ke Production? | Isi |
|---|---|---|
| `verify --manifest <json> --classes <kelas>` | Tidak | Mencocokkan ID, ukuran, dan status rujukan objek dengan manifest |
| `backup --manifest <json> --classes <kelas> --dir <folder-backup>` | Tidak | Mengunduh target beserta sha256 ke folder di luar repository |
| `delete --manifest <json> --classes <kelas> --dir <folder-backup>` | Ya, **tidak bisa dibatalkan** kecuali lewat `restore` | Memverifikasi ulang, lalu menghapus hanya target yang backup-nya cocok |
| `restore --dir <folder-backup>` | Ya | Mengunggah ulang ke nama asli dengan ID objek baru |

```
node scripts/dad-orphan-delete.mjs delete --manifest <manifest.json> --classes B-admin,B-anon,C --dir "<folder-backup>"
```

Pengaman di skrip:

- Hanya objek yang ID-nya ada di manifest untuk kelas yang diminta, ukurannya sama, tidak dirujuk pendaftar, dan punya backup dengan sha256 cocok yang dihapus.
- Kelas A selalu ditolak.
- Backup rusak menghentikan penghapusan.

Folder backup memuat isi file pendaftar (data pribadi). Simpan di penyimpanan privat di luar repository, dan hapus setelah masa simpan yang disepakati.

Jangan menghapus lewat `delete from storage.objects`: cara itu menghapus metadata tanpa menghapus file fisiknya.

## 5. Uji

`bash supabase/tests/storage_v1/run.sh` menguji skrip ke Storage API lokal: kelas A ditolak; objek yang dirujuk ditolak walau salah kelas di manifest; ukuran berubah ditolak; backup rusak menghentikan delete; delete tidak menyentuh file pendaftar; restore mengembalikan nama dan isi yang identik.

Lakukan S5 sebelum [V1](DAD_STORAGE_RENAME_V1.md).
