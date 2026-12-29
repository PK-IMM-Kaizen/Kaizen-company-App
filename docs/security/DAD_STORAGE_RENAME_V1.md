# V1 — Rename objek Storage DAD lama ke UUID

Status 29 Des 2026: **V1 selesai dan diterima secara teknis oleh pengguna.** Tahap 1 (`copy`), 2 (`apply`), dan 3 (`cleanup`) lulus (§7–§10); penutupan di §11. Tersisa: 14 objek kelas A tetap bernama lama (menunggu keputusan panitia). Backup dan mapping lokal **dipertahankan**; penerimaan V1 bukan persetujuan menghapusnya.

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

## 3. Rekonsiliasi sesudah S5 (29 Des 2026)

Dicek lewat MCP read-only dengan md5 nama dan nilai kolom, sehingga tidak ada nama yang keluar dari database. Mapping dicocokkan dengan hash yang sama.

| Kelompok | `dad_photos` | `dad_payments` | Masuk V1? | Alasan |
|---|---|---|---|---|
| Dirujuk `dad_registrations` | 42 | 42 | **Ya, 84** | Satu-satunya objek yang dibaca aplikasi |
| Kelas A (orphan, slug sama dengan pendaftar) | 7 | 7 | Tidak | Keputusan panitia: dipertahankan. Tidak dirujuk baris mana pun, jadi rename tidak berguna |
| Orphan lain | 0 | 0 | — | 57 sudah dihapus di S5 |
| **Jumlah** | **49** | **49** | 84 dari 98 | 155 − 57 (S5) = 98 = 84 + 14 |

| Cek mapping vs produksi | Hasil |
|---|---|
| Entri | 84: `foto_url` 42, `bukti_pembayaran_path` 42 |
| (baris, kolom) unik / path lama unik / path baru unik | 84 / 84 / 84 |
| Baris DB yang kedua kolomnya cocok dengan nilai lama di mapping | 42 / 42; tidak cocok 0; ID mapping yang tidak ada di DB 0 |
| Objek lama ada di bucket | 84 / 84, total 41.131.146 byte |
| Path baru yang sudah dipakai objek mana pun (semua bucket) | 0 |
| Kelas A yang menjadi target | 0 dari 14. Objek bukan target yang bukan kelas A: 0 |
| Nama baru | semua `<uuid>.<ext>`, ekstensi sama dengan aslinya (huruf kecil): jpg 53, png 20, jpeg 11 |
| Ketergantungan lain | Tidak ada trigger, FK, atau kolom `updated_at` di `dad_registrations`; tidak ada objek bernama lama di bucket lain |

**Sisa temuan sesudah V1:** 14 objek kelas A tetap bernama `<timestamp>-<nama>`. Tidak dirujuk dan bucket privat, tetapi namanya tetap memuat nama orang. Selesai bila panitia nanti memutuskan menghapusnya.

## 4. Cara kerja skrip `scripts/dad-rename-objects.mjs`

Copy, update DB, dan cleanup adalah mode terpisah, sehingga masing-masing bisa disetujui sendiri.

| Mode | Menulis ke produksi? | Isi |
|---|---|---|
| `plan --map <file>` | Tidak | Membaca 3 kolom `dad_registrations` dan menulis mapping. File yang sudah ada tidak ditimpa |
| `verify --map <file>` | Tidak | Per entri: nilai kolom sama dengan nilai lama (atau sudah path baru), objek lama ada, objek baru ada atau tidak. Keluar dengan kode 1 bila ada kesalahan |
| `copy --map <file>` | **Ya, Storage saja** | Salin objek lama ke nama baru, lalu unduh keduanya dan cocokkan sha256. DB tidak disentuh. Bisa diulang; salinan yang sudah ada tidak disalin ulang |
| `backup --map <file> --dir <dir>` | Tidak (unduh) | Unduh 84 objek lama ke `<dir>` di luar repo, dengan `index.json` (sha256, ukuran, content-type) |
| `apply --map <file>` | **Ya, DB saja** | `update … where id = … and <kolom> = <nilai lama>`. Menolak bila salinan belum ada ("jalankan copy dulu"). Berhenti di kesalahan pertama; bisa diulang |
| `rollback --map <file>` | Ya | Mengembalikan nilai lama dan menghapus salinan baru. Menolak bila objek lama sudah tidak ada ("jalankan restore dulu") |
| `cleanup --map <file> --dir <dir>` | **Ya, tidak bisa dibatalkan tanpa backup** | Menolak bila backup tidak ada atau sha256-nya rusak, bila ada baris yang belum memakai path baru, atau bila isi objek baru tidak sama dengan backup. Setelah itu menghapus 84 objek lama |
| `restore --map <file> --dir <dir>` | Ya | Unggah ulang objek lama dari backup dengan nama, isi, dan content-type asli. Untuk rollback sesudah `cleanup` |

`--dir` ditolak bila berada di dalam repo. File mapping dan backup memuat nama dan file pendaftar: simpan di luar repo, hapus setelah V1 diterima.

## 5. Bukti uji

| Uji | Hasil |
|---|---|
| `node --test tests/dadRename.test.mjs` (Storage dan DB tiruan) | **12 / 0**. Termasuk: `verify` tidak menulis; `copy` tidak menyentuh DB; `apply` tahap 2 menolak sebelum `copy`; isi salinan berbeda menghentikan `copy`; `cleanup` tanpa backup atau dengan backup rusak tidak menghapus apa pun; sesudah `cleanup`, `rollback` ditolak sampai `restore`, lalu `restore` + `rollback` = kondisi awal |
| `bash supabase/tests/storage_v1/run.sh` | **V1 22 / 22, S5 9 / 9.** storage-js dan postgrest-js asli ke `storage-api:v1.112.34`, PostgREST `v16.8`, Postgres 17 lokal. Alur bertahap lengkap `verify → copy → backup → apply → cleanup → restore → rollback`: DB, daftar nama, isi byte, dan content-type kembali persis seperti awal; orphan tidak disentuh |
| Produksi, baca saja: `plan` | `baris: 42; akan di-rename: 84; sudah UUID/dilewati: 0` |
| Produksi, baca saja: `verify` | `entri: 84; DB nilai lama: 84; DB path baru: 0; objek lama ada: 84; objek baru ada: 0; kesalahan: 0` (40 detik, 252 request). Membuktikan `info()` di gateway hosted: objek ada = ukuran, objek tidak ada = `null`, bukan error |
| Produksi, baca saja: `backup` | 84 / 84 file, sha256 84 cocok, 41.131.146 byte (sama dengan `storage.objects`), 58 detik. Folder `%USERPROFILE%\kaizen-remediasi-2026-12-29\v1-backup` |
| `npm test` / eslint | 38 / 0 / bersih |

**Belum terbukti di produksi:** `copy` (Storage hosted), `apply` (PostgREST update dengan service role), `cleanup` (remove), `restore` (upload). Ketiganya hanya diuji lokal; versi Storage hosted bisa berbeda dari image lokal. Tampilan dashboard dengan path UUID juga belum dilihat di produksi, walaupun `storagePath()` sudah menerima path polos dan pendaftaran baru memang menyimpan path polos.

## 6. Rencana eksekusi produksi

Tiap tahap butuh persetujuan sendiri. Jalankan dari root repo dengan `.env.local` yang memuat `NEXT_PUBLIC_SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY`. `M` = file mapping, `B` = folder backup.

### Tahap 0: preflight (baca saja, ulangi tepat sebelum tahap 1)

1. `node scripts/dad-rename-objects.mjs verify --map M`. Harus: `DB nilai lama: 84; objek lama ada: 84; objek baru ada: 0; kesalahan: 0`.
2. MCP: 42 baris, 98 objek DAD, 0 objek bernama UUID, `is_dad_open` false.
3. Folder backup: `index.json` 84 entri, 84 file `.bin`, sha256 cocok.

**STOP** bila ada yang berbeda. Baris DAD yang berubah sejak `plan` berarti mapping basi: buat mapping baru dengan `plan` ke file baru, lalu backup ulang.

### Tahap 1: `copy` (persetujuan 1, hanya menambah objek)

`node scripts/dad-rename-objects.mjs copy --map M`. Harus: `disalin dan sha256 cocok: 84/84`.

Checkpoint: `verify` → `DB nilai lama: 84; objek lama ada: 84; objek baru ada: 84; kesalahan: 0`. MCP: 182 objek DAD (98 + 84).

| Bila gagal | Dampak | Pemulihan |
|---|---|---|
| Error di tengah | Sebagian salinan baru ada. DB dan objek lama tidak berubah. Aplikasi tetap membaca objek lama | Ulangi `copy` (salinan yang ada dilewati), atau `rollback` untuk menghapus salinan |
| sha256 berbeda | Berhenti di entri itu; DB tidak berubah | **STOP**, laporkan. `rollback` menghapus salinan |

### Tahap 2: `apply` (persetujuan 2, update 84 kolom)

`node scripts/dad-rename-objects.mjs apply --map M`. Harus: `selesai: 84/84`.

Checkpoint postflight:

- `verify` → `DB path baru: 84; objek lama ada: 84; objek baru ada: 84; kesalahan: 0`.
- MCP: 42 baris; semua `foto_url` dan `bukti_pembayaran_path` cocok `^[0-9a-f-]{36}\.[a-z0-9]+$`; status pendaftar tidak berubah.
- Dashboard → Pendaftar DAD: 42 foto dan 42 bukti tampil; ekspor CSV berisi `dad_payments/<uuid>.<ext>` tanpa signed URL; ZIP berisi 84 file.

| Bila gagal | Dampak | Pemulihan |
|---|---|---|
| Error di tengah | Sebagian baris sudah path baru, sisanya path lama. Keduanya bisa dibuka karena kedua objek ada | Ulangi `apply`, atau `rollback` |
| Dashboard tidak menampilkan file | Tampilan admin terganggu; data dan file utuh | `rollback`: nilai lama kembali persis dan salinan baru dihapus. Kondisi identik dengan sebelum tahap 1 |

### Tahap 3: `cleanup` (persetujuan 3, menghapus 84 objek lama)

Syarat: tahap 2 lulus dan dashboard sudah dicek. Tunggu minimal 1 jam sesudah `apply`, supaya signed URL lama (TTL 3600 detik) di halaman yang masih terbuka sudah kedaluwarsa.

1. Ulangi pengecekan folder backup (tahap 0 nomor 3).
2. `node scripts/dad-rename-objects.mjs cleanup --map M --dir B`. Harus: `objek lama dihapus untuk 84 entri`.

Checkpoint postflight: `verify` → `DB path baru: 84; objek lama ada: 0; objek baru ada: 84; kesalahan: 0`. MCP: 98 objek DAD (84 UUID + 14 kelas A); tidak ada nama yang dirujuk berpola `<timestamp>-`. Dashboard: foto dan bukti tetap tampil.

| Bila gagal | Dampak | Pemulihan |
|---|---|---|
| Ditolak sebelum menghapus | Tidak ada yang terhapus | Perbaiki penyebab (backup, path, isi), ulangi |
| Error di tengah penghapusan | Sebagian objek lama terhapus. Aplikasi tidak terdampak karena DB sudah memakai path baru | Ulangi `cleanup` |
| Perlu kembali ke nama lama | — | `restore --dir B`, lalu `rollback`. Hasil identik dengan awal (diuji lokal: nama, isi, content-type, nilai DB). ID internal objek di `storage.objects` dan `created_at` akan baru; tidak dipakai aplikasi |

Sesudah V1 diterima: hapus file mapping dan folder `v1-backup` (keduanya memuat data pendaftar).

### Akses selama proses

Tidak ada downtime yang diperkirakan. Selama tahap 1 dan 2, objek lama dan baru sama-sama ada, sehingga baris mana pun selalu menunjuk file yang ada. Satu-satunya jeda: halaman Pendaftar DAD yang dibuka **sebelum** `cleanup` memegang signed URL ke objek lama; setelah `cleanup`, gambar di halaman itu gagal dimuat sampai halaman dimuat ulang. Jeda waktu 1 jam di tahap 3 mencegahnya.

### Perkiraan durasi

Diukur dari mode baca di produksi: `verify` 252 request dalam 40 detik, `backup` 84 unduhan dalam 58 detik. Perkiraan, belum diukur: `copy` sekitar 2–3 menit (84 copy + 168 unduhan), `apply` sekitar 1 menit, `cleanup` sekitar 1–2 menit.

## 7. Hasil tahap 1: `copy` (29 Des 2026)

| Cek | Hasil |
|---|---|
| Preflight | Host dan key `ujybcnivohugkynjatut` (service_role). `verify`: 84 nilai lama, 84 objek lama, 0 objek baru, 0 kesalahan. Backup 84/84 sha256 cocok. MCP: 98 objek DAD, 0 nama UUID, 42 baris `pending`, 14 kelas A |
| `copy` | `disalin dan sha256 cocok: 84/84`, exit 0, 2 menit 29 detik. Gagal: 0 |
| `verify` sesudah | `DB nilai lama: 84; DB path baru: 0; objek lama ada: 84; objek baru ada: 84; kesalahan: 0` |
| sha256 objek baru vs backup (unduhan terpisah) | 84/84 cocok; content-type 84/84 sama |
| MCP sesudah | 182 objek DAD (91/91) = 98 lama + 84 UUID; ukuran objek UUID 41.131.146 byte (= sumber); 0 objek baru di bucket lain; 0 baris DB memakai path UUID; 42 baris `pending`; 14 kelas A ada; `is_dad_open` false; 6 policy Storage; bucket tetap privat; 2 akun dashboard |

Aplikasi masih membaca objek lama. Bila V1 dibatalkan di titik ini: `rollback` menghapus 84 salinan (DB tidak berubah).

## 8. Hasil tahap 2: `apply` (29 Des 2026)

| Cek | Hasil |
|---|---|
| Preflight | `verify`: 84 nilai lama, 84 objek lama, 84 objek baru, 0 kesalahan. sha256 objek baru vs backup 84/84. Sidik jari kolom selain foto/bukti `3652be3a4f13a08cf80b2ac367a97606` |
| `apply` | `selesai: 84/84`, exit 0, 36 detik. Host `ujybcnivohugkynjatut`, skrip sha256 `9ec8fc9b06cea829…` (sama dengan yang diaudit) |
| `verify` sesudah | `DB nilai lama: 0; DB path baru: 84; objek lama ada: 84; objek baru ada: 84; kesalahan: 0` |
| MCP sesudah | `foto_url` UUID 42, `bukti_pembayaran_path` UUID 42, rujukan nama lama 0, rujukan ke objek yang tidak ada 0; 42 baris `pending`; sidik jari kolom lain tetap `3652be3a…`; 182 objek DAD (98 nama lama, 84 UUID); `is_dad_open` false; 2 akun dashboard |
| Dashboard (superadmin) | Tabel: semua foto memakai signed URL path UUID. Modal detail 42/42: foto UUID tampil 42/42, bukti UUID tampil 42/42 (satu bukti baru termuat pada percobaan kedua karena melewati batas tunggu 5 detik). Tombol status, hapus, dan unduh tidak diklik; status dan sidik jari tetap sama sesudah pengecekan |

Bila perlu kembali: `rollback` (objek lama masih ada). Tahap 3 (`cleanup`) paling cepat 1 jam sesudah `apply`.

**Uji role admin (29 Des 2026, 07:33 UTC).** Login dilakukan sendiri oleh pengguna dengan akun ber-role admin ("AKSES: ADMIN BIDANG"). Halaman Pendaftar DAD tidak ditolak; 42 baris; modal detail 42/42: foto UUID 42/42 dan bukti UUID 42/42 termuat; semua foto tabel memakai path UUID. Tombol status, hapus, dan unduh tidak diklik. Sesudahnya: `pending=42`, sidik jari kolom lain tetap `3652be3a…`, 182 objek; satu-satunya entri `system_logs` baru adalah "Login Berhasil" dari login tersebut.

**Ekspor CSV/ZIP (audit kode).** Path berasal dari baris DB yang dimuat ulang tiap halaman dibuka (`src/app/(admin)/dashboard/daftar-dad/page.tsx:155-182`); `storagePath()` meneruskan nama UUID apa adanya (`src/lib/dadExport.ts:25-31`); CSV dan ringkasan memakai `buktiExportPath()` (`dadExport.ts:40-41`); ZIP mengambil bukti dari signed URL path baru (`page.tsx:319-330,357-358`). Tidak ada nama lama yang di-hardcode. Tes `tests/dadExport.test.mjs` memakai path UUID polos. Halaman yang dibuka sebelum `apply` harus di-reload sebelum ekspor.

## 9. Preflight tahap 3: `cleanup` (29 Des 2026, 08:21 UTC, baca saja)

Lebih dari 1 jam sesudah `apply` (07:19:39 UTC). Skrip sha256 `9ec8fc9b06cea829…`, tidak berubah sejak diaudit.

| Cek | Hasil |
|---|---|
| `verify` | `DB nilai lama: 0; DB path baru: 84; objek lama ada: 84; objek baru ada: 84; kesalahan: 0` |
| Objek UUID vs backup (unduh ulang) | sha256 84/84, content-type 84/84 |
| Backup | 84 entri, 84 file, sha256 rusak 0, cocok dengan mapping 84/84 |
| DB | `foto_url` UUID 42, `bukti_pembayaran_path` UUID 42, rujukan nama lama 0, rujukan ke objek tidak ada 0; `pending=42`; sidik jari `3652be3a…` |
| Storage | 182 objek DAD, 14 kelas A ada, bucket privat, 6 policy |
| Target `cleanup` | 84 objek (42 `dad_photos`, 42 `dad_payments`), 84 unik, semua ada, semua bernama lama, 0 bernama UUID, 0 kelas A, 0 dirujuk DB, 41.131.146 byte. Target = `oldPath` tiap entri mapping |
| Perkiraan sesudah `cleanup` | 98 objek DAD = 84 UUID + 14 kelas A (satu-satunya nama lama yang tersisa) |

## 10. Hasil tahap 3: `cleanup` (29 Des 2026, 08:26 UTC)

| Cek | Hasil |
|---|---|
| Eksekusi | `objek lama dihapus untuk 84 entri`, exit 0, 55 detik. Host `ujybcnivohugkynjatut`, skrip = `HEAD` (`9ec8fc9b06cea829…`) |
| `verify` sesudah | `DB nilai lama: 0; DB path baru: 84; objek lama ada: 0; objek baru ada: 84; kesalahan: 0` |
| Objek UUID vs backup | sha256 84/84, content-type 84/84 |
| MCP | 98 objek DAD (49/49) = 84 UUID (41.131.146 byte) + 14 kelas A; nama lama selain kelas A 0; UUID tanpa rujukan 0; `foto_url`/`bukti` UUID 42/42; rujukan lama 0; rujukan ke objek tidak ada 0; `pending=42`; sidik jari `3652be3a…`; bucket privat; 6 policy; `is_dad_open` false |
| Dashboard (role admin, reload penuh) | 42 baris; modal detail: foto 42/42 dan bukti 42/42 termuat dari path UUID; tombol aksi tidak diklik; tidak ada entri `system_logs` baru |
| Backup lokal | 84 file `.bin` + `index.json` tetap ada; mapping tidak berubah |

Pemulihan bila diperlukan: `restore --dir <v1-backup>` lalu `rollback` (diuji lokal).

## 11. Penutupan V1

Diterima secara teknis oleh pengguna, 29 Des 2026.

**Hasil.** 84 objek DAD (42 foto, 42 bukti) kini bernama UUID acak tanpa nama pendaftar. Ke-84 rujukan DB menunjuk nama UUID; tidak ada rujukan ke nama lama maupun ke objek yang tidak ada. Isi tiap objek sama byte demi byte dengan aslinya (sha256 84/84). Status pendaftar dan kolom lain tidak berubah (`pending=42`, sidik jari `3652be3a…`). Dashboard tampil normal untuk superadmin dan admin. Storage DAD: 98 objek (84 UUID + 14 kelas A).

**Risiko residual.**

| Risiko | Keterangan |
|---|---|
| 14 objek kelas A | Masih bernama lama (memuat nama orang), tidak dirujuk DB. Menunggu keputusan panitia: dipertahankan, dihapus, atau di-rename. |
| Backup dan mapping lokal | Folder `v1-backup` (84 file asli, 41.131.146 byte) dan `v1-map.json` memuat foto, bukti pembayaran, dan nama pendaftar. Tersimpan di disk laptop, di luar repo, tanpa enkripsi tambahan. Risiko bocor bila laptop hilang atau disalin. |
| Pemulihan | `restore` + `rollback` hanya diuji di Storage lokal, belum di produksi. Bergantung pada backup lokal di atas. |
| Halaman dashboard lama | Tab yang dibuka sebelum `apply` memegang path lama; ekspor dari tab itu gagal sampai di-reload. Hilang sendiri sesudah reload. |
| Leaked password protection | Tidak tersedia di paket Free (langkah 1, diterima sebagai risiko). Bukan bagian V1. |

**Backup.** Dipertahankan di lokasi semula (`%USERPROFILE%\kaizen-remediasi-2026-12-29\`: `v1-backup`, `v1-map.json`, juga `s5-backup`). Tidak dihapus, dipindah, diunggah, atau diubah. Penghapusan butuh persetujuan terpisah.

**Menunggu keputusan.**

1. Panitia: nasib 14 objek kelas A.
2. Pengguna: kapan backup dan mapping V1/S5 boleh dihapus.
3. Audit akhir (prioritas 4) dan laporan akhir remediasi.
