# V1 — Rename objek Storage DAD lama ke UUID

Prosedur untuk mengganti nama objek DAD lama ke `<uuid>.<ext>`. Skrip: `scripts/dad-rename-objects.mjs`. Jumlah objek, tanggal eksekusi, dan lokasi file mapping dicatat secara internal, tidak di repository publik.

## 1. Latar belakang

Objek DAD lama diberi nama `<timestamp>-<nama-pendaftar>.<ext>`. Nama itu ikut tampil di path signed URL, di log Network browser, dan di log server Storage. File-nya tetap butuh token untuk dibuka.

Unggahan baru tidak terdampak: `src/app/api/dad/register/route.ts` memberi nama `crypto.randomUUID()`.

## 2. Pemakai path

| Tempat | Pemakaian | Setelah rename |
|---|---|---|
| `src/app/(admin)/dashboard/daftar-dad/page.tsx` | `storagePath()`, lalu `createSignedUrls` | Path polos diterima apa adanya |
| `src/lib/dadExport.ts` | Tampilan, CSV, dan ZIP memakai `storagePath()` | Sama |
| `src/app/api/dad/register/route.ts` | Pendaftaran baru: cek duplikat dan insert | Tidak terkait objek lama |

Rujukan di DB: `dad_registrations.foto_url` (URL lama atau path) dan `dad_registrations.bukti_pembayaran_path` (path, dijaga index unik `dad_registrations_bukti_path_key`). Objek tanpa rujukan (S5) tidak di-rename; tangani lewat [rekonsiliasi S5](DAD_ORPHAN_RECONCILIATION.md).

## 3. Mode skrip

| Mode | Menulis ke Production? | Isi |
|---|---|---|
| `plan --map <file>` | Tidak | Membaca kolom `dad_registrations`, lalu menulis file mapping (`id`, kolom, nilai lama, path lama, path baru). File mapping yang sudah ada tidak ditimpa |
| `apply --map <file>` | Ya | Per entri: salin objek ke nama baru, cocokkan ukuran, lalu `update … where id = … and <kolom> = <nilai lama>`. Berhenti di kesalahan pertama; bila diulang, entri yang selesai dilewati |
| `rollback --map <file>` | Ya | Mengembalikan nilai lama, memastikan nilainya benar, lalu menghapus salinan baru. Objek lama tidak disentuh |
| `cleanup --map <file>` | Ya, **tidak bisa dibatalkan** | Menolak berjalan bila ada baris yang belum menunjuk path baru atau objek barunya tidak ada. Setelah itu menghapus objek lama |

**File mapping** memuat nama objek lama, yang berisi nama pendaftar. Simpan di penyimpanan privat di luar repository, dan hapus setelah `cleanup` selesai serta diverifikasi.

## 4. Urutan

1. `plan` (hanya membaca), lalu periksa isi mapping.
2. `apply`, lalu validasi: semua `foto_url` dan `bukti_pembayaran_path` cocok dengan `^[0-9a-f-]{36}\.[a-z0-9]+$`, semua objek baru ada, dan dashboard menampilkan foto serta bukti.
3. Bila ada masalah: `rollback`.
4. Setelah terverifikasi: `cleanup`, lalu hapus file mapping.

## 5. Uji

| Uji | Cakupan |
|---|---|
| `node --test tests/dadRename.test.mjs` | `plan` hanya mengambil nama lama; `apply` bisa diulang; gagal di tengah tidak merusak baris berikutnya; ukuran beda berarti tidak ada update; `rollback` memulihkan; `cleanup` menolak bila belum siap |
| `bash supabase/tests/storage_v1/run.sh` | Skrip memakai storage-js dan postgrest-js ke Storage API, PostgREST, dan Postgres lokal |

Versi Storage hosted bisa berbeda dari image lokal, jadi jalankan `plan` dulu sebelum `apply`.
