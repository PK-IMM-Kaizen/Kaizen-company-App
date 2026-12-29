# V1 — Rename objek Storage DAD lama ke UUID

Status 29 Des 2026: **READY FOR PRODUCTION APPROVAL**, dijalankan setelah S5. Skrip sudah diuji ke Storage API lokal. Belum ada yang dijalankan di produksi.

## 1. Temuan

Objek DAD lama diberi nama `<timestamp>-<nama-pendaftar>.<ext>`. Nama itu ikut tampil di path signed URL, di log Network browser, dan di log server Storage. File-nya sendiri tetap butuh token untuk dibuka.

Unggahan baru tidak terdampak. `src/app/api/dad/register/route.ts:121` sudah memberi nama `crypto.randomUUID()`.

## 2. Inventaris (MCP read-only, 28 Des 2026)

| Bucket | Total | Dirujuk DB | Tanpa rujukan (S5) | Nama UUID |
|---|---|---|---|---|
| `dad_photos` | 86 | 42 | 44 | 0 |
| `dad_payments` | 69 | 42 | 27 | 0 |
| **Jumlah** | **155** | **84** | **71** | **0** |

Rujukan di DB:

- `dad_registrations.foto_url` berisi URL publik lama penuh untuk 42 dari 42 baris.
- `dad_registrations.bukti_pembayaran_path` berisi path saja untuk 42 dari 42 baris. Kolom ini dijaga index unik `dad_registrations_bukti_path_key`.

**Pemakai path.** Hasil grep `foto_url` dan `bukti_pembayaran_path` di `src/`:

| Tempat | Pemakaian | Setelah rename |
|---|---|---|
| `src/app/(admin)/dashboard/daftar-dad/page.tsx:175-176` | `storagePath()`, lalu `createSignedUrls` | Path polos diterima apa adanya |
| `src/lib/dadExport.ts:45-46` | Tampilan, CSV, dan ZIP memakai `storagePath()` | Sama |
| `src/app/api/dad/register/route.ts:153,190` | Pendaftaran baru: cek duplikat dan insert | Tidak terkait objek lama |

Tidak ada tabel lain, view, fungsi DB, atau API lain yang memakai path ini. `system_logs` hanya mencatat aksi dan nama, tanpa path.

**155 vs 84.** Dari 155 objek bernama lama, 84 dirujuk DB dan masuk rencana rename. 71 sisanya tidak dirujuk baris mana pun (S5), jadi tidak di-rename. Kedua himpunan ini terpisah: sebuah objek disebut orphan justru karena tidak dirujuk. `planRenames` hanya membaca kolom DB, sehingga orphan tidak mungkin masuk mapping (diuji di `storage_v1`).

**V1 baru tuntas sesudah S5.** Selama orphan belum dihapus, 71 nama berisi nama orang tetap ada di bucket. Bila panitia memutuskan menyimpan sebagian orphan, file itu tetap bernama lama. Me-rename-nya tidak berguna karena tidak ada baris yang merujuknya; sebaiknya diarsipkan di luar Storage lalu dihapus.

**Cakupan mapping** (MCP read-only, 29 Des 2026):

| Cek | Hasil |
|---|---|
| 42 baris × 2 kolom terisi | 84 rujukan |
| Nama berbeda per kolom | `foto` 42 berbeda, `bukti` 42 berbeda. Tidak ada objek yang dirujuk dua baris |
| Objek yang dirujuk ada di bucket | 42/42 foto, 42/42 bukti |
| Prefix `foto_url` | Semua `https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/`, dan didekode `storagePath()` |
| Nama ber-`%xx` atau berfolder | 0 |
| Objek yang sudah bernama UUID | 0, jadi tidak ada benturan dengan nama baru. Copy ke nama yang sudah ada juga ditolak Storage (diuji) |
| Ekstensi (semua 155 objek, huruf kecil) | jpg 70, jpeg 59, png 25, webp 1. Nama baru memakai ekstensi asli dalam huruf kecil |

## 3. Cara kerja skrip `scripts/dad-rename-objects.mjs`

| Mode | Menulis ke produksi? | Isi |
|---|---|---|
| `plan --map <file>` | Tidak | Membaca 3 kolom `dad_registrations`, lalu menulis file mapping (`id`, kolom, nilai lama, path lama, path baru `<uuid>.<ext>`). File mapping yang sudah ada tidak akan ditimpa |
| `apply --map <file>` | Ya | Per entri: salin objek ke nama baru, cocokkan ukuran salinan dengan aslinya, lalu `update … where id = … and <kolom> = <nilai lama>`. Berhenti di kesalahan pertama. Bila diulang, entri yang sudah selesai dilewati |
| `rollback --map <file>` | Ya | Mengembalikan nilai lama (`where <kolom> = <path baru>`), memastikan nilainya benar, lalu menghapus salinan baru. Objek lama tidak disentuh |
| `cleanup --map <file>` | Ya, **tidak bisa dibatalkan** | Menolak berjalan bila ada baris yang belum menunjuk path baru, atau bila objek barunya tidak ada. Setelah itu baru menghapus objek lama |

**Backup.** Objek lama tetap ada sampai `cleanup`. File mapping berfungsi sebagai backup nilai kolom lama.

**Penyimpanan file mapping.** File ini memuat nama objek lama, yang berisi nama pendaftar. Simpan di luar repo, misalnya `%USERPROFILE%\dad-v1-map.json`, dan hapus setelah `cleanup` selesai serta diverifikasi.

**Validasi sesudah `apply`:**

- MCP read-only: semua `foto_url` dan `bukti_pembayaran_path` cocok dengan `^[0-9a-f-]{36}\.[a-z0-9]+$`, dan semua objek baru ada.
- Dashboard: foto 42/42 dan bukti tampil, CSV dan ZIP berisi path UUID.

## 4. Bukti uji

| Uji | Hasil |
|---|---|
| `node --test tests/dadRename.test.mjs` (Storage dan DB tiruan) | 7 pass / 0 fail |
| Isi tes | `plan` hanya mengambil nama lama, URL lama didekode, ekstensi dijadikan huruf kecil. `apply` bisa diulang. Gagal di tengah membuat baris berikutnya tetap utuh. Ukuran salinan beda berarti tidak ada update. Baris yang berubah sejak `plan` membuat proses berhenti. `rollback` memulihkan keadaan. `cleanup` menolak bila belum siap |
| Tes mutasi | Tanpa cek ukuran: 1 tes gagal. Tanpa cek `cleanup`: 1 tes gagal |
| `bash supabase/tests/storage_v1/run.sh` | **15 / 15.** Skrip memakai storage-js dan postgrest-js asli ke `storage-api:v1.112.34`, PostgREST `v16.8`, dan Postgres 17 lokal (network Docker sendiri, port 127.0.0.1). Yang diuji: `info()` objek tidak ada mengembalikan `null`; isi salinan identik byte-per-byte; content-type ikut tersalin; `apply` diulang tidak menyalin ulang; copy ke nama yang ada ditolak; `rollback` mengembalikan DB persis dan objek lama utuh; `cleanup` sebelum `apply` ditolak; `cleanup` tidak menyentuh orphan |
| Batas | Versi Storage hosted bisa berbeda dari image lokal. Mode CLI (`createClient` satu URL) tidak diuji karena tidak ada gateway Kong. Karena itu jalankan `plan` dulu di produksi; `plan` hanya membaca |

## 5. Langkah produksi (perlu persetujuan)

1. `plan` **sudah dijalankan** 29 Des 2026, hanya membaca. Hasil: `baris: 42; akan di-rename: 84; sudah UUID/dilewati: 0`.
   - Mapping: 42 `foto_url` + 42 `bukti_pembayaran_path`; 84 path lama unik, 84 path baru unik, semuanya berpola `<uuid>.<ext>` (jpg 53, png 20, jpeg 11).
   - Irisan dengan target S5: 0.
   - File: `%USERPROFILE%\kaizen-remediasi-2026-12-29\v1-map.json`, di luar repo dan memuat nama objek.
   - Bila baris DAD berubah sebelum `apply`, skrip berhenti di baris itu; jalankan `plan` ulang dengan nama file baru.
2. Kalau mau, pilih jendela waktu saat admin tidak sedang membuka dashboard. Pendaftaran DAD sedang tutup.
3. Jalankan `apply`, lalu validasi §3.
4. Jika ada masalah, jalankan `rollback`.
5. Setelah dashboard terverifikasi: jalankan `cleanup`, hapus file mapping, lalu cek MCP bahwa tidak ada lagi objek yang dirujuk dengan nama berpola `<timestamp>-`.
