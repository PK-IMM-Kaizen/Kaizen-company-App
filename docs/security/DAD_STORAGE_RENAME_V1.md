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
| `plan --map <file>` | Tidak | Membaca kolom `dad_registrations`, lalu menulis file mapping baru. File mapping yang sudah ada tidak ditimpa |
| `verify --map <file>` | Tidak | Mencocokkan mapping dengan isi DB dan Storage |
| `copy --map <file>` | Ya (Storage) | Menyalin objek ke nama baru dan mencocokkan sha256. DB tidak disentuh |
| `backup --map <file> --dir <folder>` | Tidak | Mengunduh objek lama beserta sha256 ke folder di luar repository |
| `apply --map <file>` | Ya (DB) | Memperbarui path di DB. Menolak bila salinan belum ada |
| `rollback --map <file>` | Ya | Mengembalikan path lama dan menghapus salinan baru |
| `cleanup --map <file> --dir <folder>` | Ya, **tidak bisa dibatalkan** | Menghapus objek lama. Wajib ada backup yang cocok |
| `restore --map <file> --dir <folder>` | Ya | Mengunggah ulang objek lama dari backup, sebelum rollback pasca-`cleanup` |

Skrip menolak `--dir` di dalam repository, karena isinya file pendaftar.

**File mapping** memuat nama objek lama, yang berisi nama pendaftar. Simpan di penyimpanan privat di luar repository, dan hapus setelah `cleanup` selesai serta diverifikasi.

## 4. Urutan

1. `plan`, lalu `verify` (keduanya hanya membaca).
2. `copy`, lalu `backup`.
3. `apply`, lalu validasi: semua `foto_url` dan `bukti_pembayaran_path` cocok dengan `^[0-9a-f-]{36}\.[a-z0-9]+$`, semua objek baru ada, dan dashboard menampilkan foto serta bukti.
4. Bila ada masalah sebelum `cleanup`: `rollback`.
5. Setelah terverifikasi: `cleanup`, lalu hapus file mapping.
6. Bila perlu kembali setelah `cleanup`: `restore`, lalu `rollback`.

## 5. Uji

| Uji | Cakupan |
|---|---|
| `node --test tests/dadRename.test.mjs` | `plan` hanya mengambil nama lama; `verify` hanya membaca; `copy` dan `apply` bisa diulang; ukuran atau isi salinan berbeda menghentikan proses tanpa update; `rollback` memulihkan; `cleanup` menolak tanpa backup yang utuh; `restore` lalu `rollback` mengembalikan kondisi awal |
| `bash supabase/tests/storage_v1/run.sh` | Skrip memakai storage-js dan postgrest-js ke Storage API, PostgREST, dan Postgres lokal |

Versi Storage hosted bisa berbeda dari image lokal, jadi jalankan `plan` dulu sebelum `apply`.
