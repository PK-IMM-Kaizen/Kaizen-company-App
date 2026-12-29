# S5 — Rekonsiliasi file DAD tanpa rujukan

Status 28 Des 2026: **BLOCKED, menunggu keputusan panitia.** Tidak ada file yang dihapus.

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

## 5. Cara menghapus (setelah keputusan; tidak bisa dibatalkan)

1. Unduh dulu file yang akan dihapus kalau panitia ingin menyimpan arsip.
2. Hapus lewat Dashboard → Storage per file, atau lewat Storage API dengan service role.
3. Jangan pakai `delete from storage.objects`. Cara itu menghapus metadata tanpa menghapus file fisiknya.
4. Verifikasi dengan MCP read-only: jumlah objek berkurang tepat sebanyak yang disetujui, dan 84 objek yang dirujuk tetap ada.

Lakukan S5 sebelum V1 ([DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md)). Dengan begitu, hanya 84 objek yang dirujuk yang tersisa untuk di-rename.
