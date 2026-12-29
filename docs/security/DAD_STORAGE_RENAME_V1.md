# V1 — Rename objek Storage DAD lama ke UUID

Status 28 Des 2026: **READY FOR PRODUCTION APPROVAL.** Skrip dan tes sudah siap. Belum ada yang dijalankan di produksi.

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

**Urutan dengan S5.** 71 objek tanpa rujukan tidak di-rename. Nasibnya ditentukan di [rekonsiliasi S5](DAD_ORPHAN_RECONCILIATION.md).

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
| Uji ke Storage sungguhan | **Belum.** Tidak ada staging, dan Docker lokal tidak punya Storage API |

## 5. Langkah produksi (perlu persetujuan)

1. Jalankan `plan` di perangkat sendiri dengan `.env.local`. Hasil yang diharapkan: `akan di-rename: 84`.
2. Kalau mau, pilih jendela waktu saat admin tidak sedang membuka dashboard. Pendaftaran DAD sedang tutup.
3. Jalankan `apply`, lalu validasi §3.
4. Jika ada masalah, jalankan `rollback`.
5. Setelah dashboard terverifikasi: jalankan `cleanup`, hapus file mapping, lalu cek MCP bahwa tidak ada lagi objek yang dirujuk dengan nama berpola `<timestamp>-`.
