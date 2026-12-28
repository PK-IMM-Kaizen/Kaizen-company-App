# Audit Keamanan Supabase Produksi (Read-Only) — 28 Desember 2026

Audit Phase 1 untuk database produksi IMM Kaizen. Semua pemeriksaan dilakukan lewat MCP `supabase-kaizen`
(`read_only=true`, `project_ref` terkunci) dan hanya memakai query `SELECT`, katalog Postgres, Security Advisor,
dan log. Tidak ada data, schema, RLS, Storage, atau Auth yang diubah. Tidak ada data pribadi mentah yang ditampilkan:
data pendaftar DAD hanya dihitung, dan nama file hanya dilihat bentuknya (huruf → `a`, angka → `9`).

Label yang dipakai:

- **Fakta**: terlihat langsung dari hasil query.
- **Dugaan**: kesimpulan dari fakta, belum dibuktikan.
- **Belum diperiksa**: tidak bisa dilihat dengan akses read-only ini.

## 1. Identitas project

| Hal | Hasil | Status |
|---|---|---|
| Project ref | `ujybcnivohugkynjatut`, sama dengan `NEXT_PUBLIC_SUPABASE_URL` dan URL di policy produksi | Fakta |
| Koneksi | `current_user = session_user = supabase_read_only_user`, `transaction_read_only = on` | Fakta |
| Postgres | 17.11 | Fakta |
| Nama project di dashboard | tidak tersedia: tool akun dimatikan oleh `project_ref` | Belum diperiksa |

## 2. Ringkasan

| ID | Tingkat | Temuan |
|---|---|---|
| S1 | HIGH | Trigger `handle_new_user` di produksi mengisi `role = 'admin'` untuk setiap akun baru. Kini dinetralkan oleh guard dari Migrasi A. |
| S2 | HIGH | Migrasi B belum diterapkan. Siapa pun bisa insert ke `dad_registrations` dan upload ke bucket DAD walau DAD ditutup. |
| S3 | HIGH | Bucket `dad_photos` publik: 86 foto, 44 di antaranya tanpa pemilik. Nama file berpola `waktu-nama.ext`. |
| S4 | MEDIUM | `site_settings.value` bertipe `boolean`. `web_settings` tidak bisa disimpan, sehingga maintenance dan "Akses Role Admin" tidak pernah berlaku. |
| S5 | MEDIUM | 71 file DAD tanpa pemilik (44 foto + 27 bukti bayar) masih tersimpan. |
| S6 | MEDIUM | `handle_new_user` adalah SECURITY DEFINER tanpa `search_path` dan bisa dieksekusi `anon`/`authenticated`. |
| S7 | LOW | Policy sisa template `Allow public upload payment proof` (role `public`, bucket `nama_bucket_kamu`). |
| S8 | LOW | Leaked password protection di Supabase Auth mati. |
| S9 | LOW | `anon`/`authenticated` punya grant tabel penuh, termasuk `TRUNCATE`, pada hampir semua tabel. |
| S10 | INFO | Kolom `profiles.superadmin` (text, NOT NULL, default `'admin'`) tidak dipakai policy maupun kode. |
| S11 | INFO | `supabase_migrations` kosong: migrasi repo diterapkan manual lewat SQL Editor. |
| S12 | INFO | Tidak ditemukan indikasi eksploitasi pada data yang bisa dilihat. Log hanya tersedia 24 jam. |

Tidak ada temuan CRITICAL yang masih terbuka. S1 akan menjadi CRITICAL lagi bila trigger guard hilang atau dimatikan.

## 3. Status migrasi repo di produksi

| Migrasi | Status | Bukti (fakta) |
|---|---|---|
| `20261210000000_security_hardening.sql` | Diterapkan | Ada `private.is_admin`, `private.is_superadmin`, `private.dashboard_role` dengan `search_path=''`; semua policy `* : admin *` memakai `(select private.is_admin())` |
| `20261228000000_profile_role_guard.sql` (A) | **Diterapkan seluruhnya** | `private.guard_profile_role` ada; trigger `guard_profile_role` BEFORE INSERT OR UPDATE aktif (`tgenabled = O`); `profiles.role` nullable tanpa default; `aspirations.created_at` default `now()`; policy `aspirations: public submit` berisi batas 100/50/1–2000 |
| `20261228000100_dad_server_registration.sql` (B) | **Belum diterapkan sama sekali** | `private.can_manage_dad` tidak ada; policy `dad_registrations: public register` dan `dad buckets: public upload` masih ada; `dad_photos.public = true`; index `dad_registrations_bukti_path_key` tidak ada; `anon` masih punya grant INSERT ke `dad_registrations` |

Semua kemungkinan kegagalan Migrasi B di produksi sudah dicek:

- Run sebelumnya yang gagal (error `42883`) sudah di-rollback seluruhnya, karena tidak ada satu pun objek B yang tertinggal.
- Versi B di repo sudah memakai `to_jsonb()` untuk membaca `site_settings.value`, jadi cocok dengan kolom `boolean`.
- Duplikat `bukti_pembayaran_path` = 0, jadi unique index tidak akan gagal.

## 4. Temuan rinci

### S1 — HIGH: trigger pendaftaran mengisi role `admin`

- **Fakta.** `public.handle_new_user()` berisi `INSERT INTO public.profiles (id, email, role) VALUES (new.id, new.email, 'admin')`. Fungsi ini dipanggil oleh trigger `on_auth_user_created` AFTER INSERT ON `auth.users`.
- **Fakta.** Trigger `guard_profile_role` (BEFORE INSERT) aktif. Insert dari Supabase Auth berjalan dengan `session_user = supabase_auth_admin`, yang bukan role tepercaya, sehingga `role` dipaksa `null`.
- **Fakta.** Hanya ada 2 akun Auth, keduanya dibuat 2026-10-13 dengan provider email: 1 `superadmin` dan 1 `admin`. Tidak ada akun baru dalam 60 hari, tidak ada akun anonim, dan tidak ada akun dashboard yang dibuat lewat alur konfirmasi email (`confirmation_sent_at`).
- **Dugaan.** Sebelum Migrasi A, siapa pun yang mendaftar lewat `POST /auth/v1/signup` dengan anon key publik otomatis menjadi admin. Admin bisa membaca semua data DAD dan mengubah konten. Celah ini nyata, tetapi tidak ada bukti pernah dipakai: tidak ada akun asing.
- **Belum diperiksa.** Status "Allow new users to sign up". Pengaturan Auth tidak bisa dibaca lewat SQL read-only. Pemeriksaan sebelumnya lewat endpoint publik menunjukkan sign-up aktif.
- **Belum diuji di produksi.** Guard tidak saya uji dengan membuat akun nyata, karena itu operasi tulis. Perilakunya sudah diuji di test RLS lokal (123/0), termasuk simulasi trigger yang mengisi `'admin'`.
- **Kode terkait.** `supabase/migrations/20261228000000_profile_role_guard.sql`, `src/app/api/users/route.ts` (upsert role lewat service role).
- **Rekomendasi.**
  1. Matikan sign-up publik di Auth, karena semua akun dibuat superadmin lewat `/api/users`.
  2. Ubah `handle_new_user` agar mengisi `role = null` dan memakai `set search_path = ''` (sekaligus menutup S6).

### S2 — HIGH: Migrasi B belum diterapkan, pendaftaran DAD terbuka langsung

- **Fakta.** `site_settings.is_dad_open = false`, tetapi:
  - policy `dad_registrations: public register` masih mengizinkan `anon` insert;
  - policy `dad buckets: public upload` masih mengizinkan `anon` upload ke `dad_photos` dan `dad_payments`.
- **Dampak.**
  - Penutupan DAD hanya berlaku di form web. Lewat REST API dengan anon key publik, orang tetap bisa membuat baris pendaftar palsu dan mengunggah file.
  - Aturan ukuran dan MIME tetap berlaku di bucket: foto maks. 10 MB, bukti bayar maks. 5 MB.
  - `dad_photos` publik, jadi file yang diunggah langsung bisa diakses lewat URL di domain Supabase project. Bucket ini bisa disalahgunakan untuk hosting gambar.
- **Fakta.** Tidak ada insert atau upload DAD dalam 24 jam terakhir (edge log). Pendaftaran terakhir 2026-12-04.
- **Kode terkait.** `supabase/migrations/20261228000100_dad_server_registration.sql`, `src/app/api/dad/register/route.ts`.
- **Rekomendasi.** Deploy kode baru, lalu terapkan Migrasi B. Selama kode belum di-deploy, form DAD tetap butuh policy lama. Karena DAD sedang ditutup, opsi sementaranya adalah menerapkan B lebih dulu: form lama memang akan gagal, tetapi saat ini form itu tidak dipakai. Keputusan ini di tangan Anda.

### S3 — HIGH: foto pendaftar DAD dapat diakses publik

- **Fakta.** Bucket `dad_photos` `public = true` dan berisi 86 objek. Semua 42 baris `dad_registrations` menyimpan `foto_url` berupa URL publik penuh.
- **Fakta.** Tidak ada policy SELECT `storage.objects` untuk `anon`, jadi isi bucket tidak bisa di-list. Akses butuh URL atau nama file.
- **Fakta.** Bentuk nama file `9-a-a-a.a`, yaitu angka (kemungkinan timestamp) diikuti beberapa kata. Tidak ada satu pun yang berbentuk UUID (155/155 objek DAD).
- **Dugaan kuat.** Kata-kata di nama file adalah nama pendaftar. Jadi nama file sendiri sudah memuat data pribadi, dan URL bisa ditebak oleh orang yang tahu nama dan perkiraan waktu daftar.
- **Fakta.** `dad_payments` sudah private.
- **Fakta.** Dalam 24 jam terakhir tidak ada request ke `dad_photos`. Request storage hanya ke `news_images` dan `pengurus_photos`. Log lebih lama tidak tersedia (retensi sekitar 1 hari), jadi akses sebelum itu **tidak bisa dipastikan**.
- **Rekomendasi.**
  1. Terapkan Migrasi B, yang menjadikan `dad_photos` private. Dashboard sudah memakai signed URL, termasuk untuk `foto_url` lama.
  2. Pertimbangkan mengganti nama file lama ke UUID. Ini perubahan data dan perlu persetujuan terpisah.

### S4 — MEDIUM: `site_settings.value` bertipe boolean

- **Fakta.** Kolom `value` bertipe `boolean`. Hanya ada 1 baris, `is_dad_open = false`. Baris `web_settings` tidak ada.
- **Dampak.**
  - Pengaturan Web (`upsert web_settings: <objek>`) tidak bisa tersimpan.
  - Mode maintenance, pengaturan halaman publik, "Akses Role Admin", dan pengumuman selalu memakai default, yaitu semua terbuka.
  - Pembatasan admin untuk halaman dan data DAD (`isAdminPageBlocked`, `can_manage_dad`) tidak berlaku di produksi.
- **Dugaan.** Superadmin pernah menyimpan pengaturan dan mendapat error, atau belum pernah menyimpan sama sekali.
- **Kode terkait.** `src/app/(admin)/dashboard/pengaturan-web/page.tsx`, `src/lib/webSettings.ts`, `src/proxy.ts`, Migrasi B (sudah aman untuk boolean).
- **Rekomendasi.** Migrasi terpisah: ubah `value` menjadi `jsonb` dengan `using to_jsonb(value)`. Nilai `false` tetap `false`, dan `Boolean(dadRow.value)` di kode tetap berfungsi. Ini perubahan schema dan perlu persetujuan.

### S5 — MEDIUM: file DAD tanpa pemilik

- **Fakta.** 44 dari 86 foto dan 27 dari 69 bukti bayar tidak dirujuk oleh baris `dad_registrations` mana pun. 110 objek DAD tidak punya `owner` karena diunggah oleh anon.
- **Dugaan.** File-file ini berasal dari pendaftaran yang gagal di tengah atau dikirim ulang dengan alur lama, sebelum ada pembersihan file.
- **Dampak.** Data pribadi (foto dan bukti bayar) tersimpan tanpa tujuan. 44 foto di antaranya ada di bucket publik (S3).
- **Rekomendasi.**
  1. Tinjau daftar file itu lewat `supabase/audit/04_dad_storage_exposure.sql` blok 3.
  2. Hapus lewat dashboard Storage atau API Storage, jangan lewat SQL.
  3. Penghapusan ini tidak bisa dibatalkan, jadi lakukan setelah ada konfirmasi panitia.

### S6 — MEDIUM: `handle_new_user` SECURITY DEFINER tanpa `search_path`

- **Fakta (Security Advisor).** Ada dua lint:
  - `function_search_path_mutable`;
  - `anon_security_definer_function_executable` / `authenticated_…`: fungsi ini bisa dipanggil lewat `/rest/v1/rpc/handle_new_user`.
- **Dugaan.** Pemanggilan lewat RPC akan gagal karena fungsi trigger hanya bisa dijalankan sebagai trigger. Risiko utamanya ada pada `search_path` yang tidak dikunci.
- **Rekomendasi.** Di migrasi yang sama dengan S1:
  - `create or replace` dengan `set search_path = ''` dan `role = null`;
  - `revoke execute on function public.handle_new_user() from public, anon, authenticated`.

### S7 — LOW: policy sisa template

- **Fakta.** Policy `Allow public upload payment proof` (INSERT, role `public`, `bucket_id = 'nama_bucket_kamu'`) ada di `storage.objects`. Bucket `nama_bucket_kamu` tidak ada.
- **Dampak.** Saat ini tidak berpengaruh. Kalau suatu saat ada bucket dengan nama itu, siapa pun bisa mengunggah ke sana.
- **Rekomendasi.** `drop policy` ini lewat migrasi terpisah `20261228000300_drop_template_storage_policy.sql`. Migrasi B tidak mencakup policy ini.

### S8 — LOW: leaked password protection mati

- **Fakta (Security Advisor).** `auth_leaked_password_protection`.
- **Rekomendasi.** Aktifkan di Auth → Providers → Email → Password security.

### S9 — LOW: grant tabel terlalu luas

- **Fakta.** `anon` dan `authenticated` punya `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` pada semua tabel publik. Pengecualiannya `profiles` (tanpa INSERT/UPDATE/DELETE) dan `system_logs` (tanpa UPDATE/DELETE).
- **Dampak.** RLS tetap membatasi baris untuk SELECT, INSERT, UPDATE, dan DELETE. `TRUNCATE` tidak dibatasi RLS, tetapi PostgREST tidak menyediakan operasi itu. Ini lapisan pertahanan cadangan, bukan celah langsung.
- **Rekomendasi.** Opsional: `revoke truncate, trigger, references on all tables in schema public from anon, authenticated`.

### S10 — INFO: kolom `profiles.superadmin`

- **Fakta.** Kolom `superadmin` text, NOT NULL, default `'admin'`. Nilainya sama dengan `role` pada 2 baris yang ada.
- **Fakta.** Tidak dipakai di policy, fungsi, maupun kode aplikasi (hanya ada di string literal role).
- **Rekomendasi.** Biarkan dulu. Kalau nanti dihapus, pastikan `/api/users` tetap berjalan; saat ini kolom ini terisi oleh default.

### S11 — INFO: riwayat migrasi tidak tercatat

- **Fakta.** `list_migrations` kosong, artinya migrasi diterapkan manual lewat SQL Editor.
- **Rekomendasi.** Catat tanggal penerapan setiap migrasi di `docs/technical/development-deployment.md`, atau mulai memakai `supabase db push`.

### S12 — INFO: indikasi insiden

- **Fakta.** Tidak ada akun Auth asing, tidak ada akun dashboard yang tidak dikenal, dan tidak ada akses DAD dalam 24 jam terakhir.
- **Fakta.** Ada 152 baris `system_logs`, 36 di antaranya dari 30 hari terakhir, dengan aksi `Login Berhasil`, `Login Gagal`, dan `Login Diblokir`. Isinya tidak saya tampilkan.
- **Belum diperiksa.** Akses ke `dad_photos` dan pendaftaran Auth sebelum 24 jam terakhir, karena retensi log habis. Jadi tidak ada **bukti akses tidak sah**, tetapi tidak adanya bukti juga tidak bisa dipastikan untuk periode sebelumnya.

## 5. Ringkasan RLS dan policy

- RLS aktif di 12 tabel `public`. Tidak ada tabel tanpa RLS.
- Baca publik: `agendas`, `alumni`, `divisions`, `pengurus`, `products`, `organization_profile`, `news` (hanya `published`), dan `site_settings` (key `is_dad_open` dan `web_settings`).
- Tulis publik: `aspirations` (insert dengan batas panjang) dan `dad_registrations` (insert, S2).
- `profiles`: pengguna hanya bisa membaca barisnya sendiri, dan tidak ada grant tulis untuk `anon`/`authenticated`.
- `system_logs`: admin bisa append dan baca, tetapi tidak bisa mengubah atau menghapus.
- Storage:
  - `app buckets: admin *` mencakup semua bucket aplikasi, termasuk bucket DAD;
  - `dad buckets: public upload` masih ada (S2);
  - tidak ada policy SELECT untuk `anon`.

## 6. Yang belum dapat diperiksa

- Pengaturan Supabase Auth: sign-up, confirm email, anonymous sign-in, rate limit, redirect URL, panjang password, dan MFA. Perlu dicek manual di Dashboard → Authentication.
- Nama project di dashboard.
- Log lebih dari 24 jam.
- Pengaturan di luar database: API keys, network restrictions, backup/PITR, dan custom domain.

## 7. Rekomendasi urutan remediasi

Setiap langkah butuh persetujuan Anda. Saya belum menjalankan satu pun.

1. **Auth (manual di dashboard):** matikan "Allow new users to sign up" dan aktifkan leaked password protection. (S1, S8)
2. **Commit dan deploy kode remediasi** sesuai rencana commit sebelumnya.
3. **Migrasi B** (`20261228000100_dad_server_registration.sql`, versi yang sudah diperbaiki), dijalankan setelah deploy. S7 ditangani migrasi terpisah `20261228000300`. (S2, S3, S7)
4. **Migrasi baru `handle_new_user`:** isi `role = null`, set `search_path = ''`, dan revoke execute dari `anon`/`authenticated`. (S1, S6)
5. **Migrasi baru `site_settings.value` → `jsonb`,** lalu uji Pengaturan Web di preview. (S4)
6. **Pembersihan file DAD tanpa pemilik** lewat Storage, setelah daftarnya ditinjau panitia. Opsional: ganti nama file lama ke UUID. (S5, S3)
7. **Opsional:** revoke grant `TRUNCATE`/`TRIGGER`/`REFERENCES` dan catat riwayat migrasi. (S9, S11)
8. Jalankan ulang audit ini setelah langkah 3–5.

Rencana rinci, draft migrasi, panduan Auth, dan checklist uji ada di [SUPABASE_REMEDIATION_PLAN.md](SUPABASE_REMEDIATION_PLAN.md); urutan di sana menggantikan daftar ini.

Langkah 3 bisa dimajukan sebelum langkah 2 karena DAD sedang ditutup. Akibatnya, form lama akan gagal kalau ada yang mencoba mendaftar.

## 8. Query yang dipakai

Semua read-only, dijalankan sebagai `supabase_read_only_user`:

- `pg_policies` (schema `public`, `storage`)
- `pg_trigger` dengan `pg_get_triggerdef`
- `pg_proc` dengan `pg_get_functiondef` dan `aclexplode(proacl)`
- `pg_class.relacl` dengan `aclexplode`
- `storage.buckets`, dan `storage.objects` (hitungan, file tanpa pemilik, bentuk nama)
- `auth.users` digabung dengan `public.profiles` (hitungan dan tanggal, tanpa email)
- `public.site_settings`, `pg_indexes`, `information_schema.columns`, `pg_extension`
- MCP: `list_tables`, `list_migrations`, `get_advisors(security)`, dan `query_logs` (edge log 24 jam, agregat per path)
