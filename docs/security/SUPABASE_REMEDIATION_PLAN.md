# Rencana Remediasi Supabase Produksi — 28 Desember 2026

Dokumen ini adalah tindak lanjut dari [audit read-only](SUPABASE_SECURITY_AUDIT.md). Kode remediasi sudah live di Vercel (§5.1). **Migrasi B dan migrasi-migrasi setelahnya belum dijalankan di produksi.** Setiap SQL ditinjau dan dijalankan manual di SQL Editor setelah Anda setujui.

## 1. Review Migrasi B (`20261228000100_dad_server_registration.sql`)

### 1.1 Kecocokan dengan kondisi produksi

| Bagian | Kondisi produksi | Hasil |
|---|---|---|
| `private.can_manage_dad()` | `site_settings.value` = `boolean`, baris `web_settings` tidak ada | Cocok. `to_jsonb()` menerima boolean. Baris `web_settings` yang tidak ada menghasilkan `'true'` (admin diizinkan), sama seperti perilaku aplikasi |
| Unique index `bukti_pembayaran_path` | 0 duplikat dari 42 baris | Akan berhasil |
| `drop policy if exists …` | Nama policy produksi sama persis dengan nama di migrasi | Policy lama terhapus |
| `revoke insert … from anon, authenticated` | Saat ini `anon` dan `authenticated` punya INSERT | Tercabut. `service_role` tetap punya, jadi `/api/dad/register` tetap berjalan |
| `update storage.buckets set public = false where id = 'dad_photos'` | `dad_photos.public = true` | Berubah ke private. Trigger proteksi bucket hanya aktif untuk kolom lifecycle, jadi update ini tidak terhalang |
| Daftar bucket di policy `app buckets: *` | Produksi tidak punya bucket `alumni_photos` | Tidak masalah, nama yang tidak ada hanya diabaikan |
| Transaksi | `begin … commit` | Kalau ada yang gagal, semuanya batal |

Run sebelumnya yang gagal dengan error `42883` sudah ter-rollback bersih. Tidak ada objek dari Migrasi B yang tertinggal di produksi.

### 1.2 Fail-closed `can_manage_dad()`

| Pemanggil | Hasil |
|---|---|
| `anon`, atau akun tanpa profil / `role` null / akun dibanned | `false`, karena `dashboard_role()` bernilai null dan `is_admin()`/`is_superadmin()` memakai `coalesce(…, false)` |
| `superadmin` | `true` |
| `admin`, dengan `web_settings` tidak ada / bukan objek / `adminPages` tidak memuat kunci DAD | `true`, mengikuti default aplikasi (semua halaman admin aktif) |
| `admin`, dengan `adminPages['/dashboard/daftar-dad'] = false` | `false` |

Satu-satunya jalur yang "terbuka secara default" adalah admin yang sah ketika pengaturan tidak ada. Ini disengaja dan sama dengan perilaku `isAdminPageBlocked()` di `src/proxy.ts`. Peran lain selalu ditolak.

`grant execute … to anon` tidak menambah akses. Semua policy yang memakai fungsi ini hanya berlaku untuk `to authenticated`, dan untuk `anon` fungsi ini selalu bernilai `false`.

### 1.3 Cakupan policy sesudah Migrasi B

- **`dad_registrations`**:
  - `anon` tidak punya policy apa pun dan grant INSERT-nya dicabut.
  - `authenticated` hanya bisa SELECT, UPDATE, dan DELETE bila `can_manage_dad()`.
  - Tidak ada policy INSERT untuk siapa pun kecuali `service_role` (yang melewati RLS).
- **`site_settings`**:
  - Baca publik tidak berubah.
  - Admin hanya bisa insert atau update baris `is_dad_open`, dan hanya bila `can_manage_dad()`.
  - Superadmin bisa mengubah semua baris.
- **Storage, bucket konten** (`pengurus_photos`, `news_images`, `ekowir_images`, `organization-assets`, `alumni_photos`): admin bisa read, upload, update, dan delete. Ini sama seperti sebelumnya.
- **Storage, bucket DAD** (`dad_photos`, `dad_payments`):
  - `can_manage_dad()` hanya mendapat read (untuk signed URL) dan delete. Sebelumnya admin juga bisa upload dan update.
  - `anon` tidak punya policy sama sekali.
  - Upload hanya lewat signed upload URL dari server.

Tidak ada policy yang menjadi lebih longgar. Semua perubahan mempersempit akses.

### 1.4 Policy `Allow public upload payment proof` (S7)

- Nama persisnya `Allow public upload payment proof`. Jenisnya INSERT di `storage.objects`, untuk role `public`, dengan `with check (bucket_id = 'nama_bucket_kamu')`.
- **Policy ini tidak tercakup di Migrasi B**, karena B hanya menghapus policy dengan nama yang memang ia kelola.
- Saya menyiapkan migrasi terpisah, `20261228000300_drop_template_storage_policy.sql`. Migrasi ini tidak bergantung pada migrasi lain, jadi boleh dijalankan kapan saja.

### 1.5 Dampak Migrasi B pada kode

| Bagian | Dampak |
|---|---|
| Form `/daftar-dad` versi lama (insert langsung dari browser) | **Gagal**, karena policy dan grant INSERT dicabut. Karena itu kode baru wajib di-deploy lebih dulu. Saat ini `is_dad_open = false`, jadi form tidak dipakai |
| `/api/dad/register` (kode baru) | Berjalan, karena memakai service role dan signed upload URL |
| Dashboard Pendaftar DAD (kode baru) | Foto dan bukti tampil lewat `createSignedUrls`. `foto_url` lama yang berupa URL publik diubah ke path oleh `storagePath()` |
| Dashboard Pendaftar DAD (kode lama) | **Foto tidak tampil**, karena kode lama memakai URL publik |
| Ekspor CSV | Kolom `foto_url` lama tetap berisi URL publik lama, yang menjadi 400 setelah bucket private. Ini kosmetik, tidak ada data yang hilang |
| Toggle "Buka/Tutup DAD" oleh admin | Tetap berjalan selama halaman DAD diizinkan untuk admin. Saat ini selalu diizinkan, lihat S4 |
| Halaman publik lain | Tidak terpengaruh. Tidak ada halaman publik yang memakai bucket DAD |

**Kesimpulan:** prasyarat "kode baru sudah ter-deploy" sudah terpenuhi (§5.1). Migrasi B siap dijalankan setelah perbaikan `to_jsonb` di-commit; langkahnya ada di §7. Belum diuji ulang: perubahan `to_jsonb` belum dijalankan di Postgres mana pun, karena Docker tidak diizinkan.

## 2. Draft migrasi lain (siap ditinjau)

| File | Temuan | Isi | Risiko | Dampak ke aplikasi |
|---|---|---|---|---|
| `20261228000200_harden_handle_new_user.sql` | S1, S6 | `handle_new_user` tidak lagi mengisi `role`; `set search_path = ''`; `revoke all … from public, anon, authenticated` | Rendah. Trigger `on_auth_user_created` tidak disentuh, dan hak EXECUTE fungsi trigger hanya diperiksa saat `CREATE TRIGGER`. Kalau ternyata pembuatan akun gagal, rollback dengan `grant execute on function public.handle_new_user() to public` | Tidak ada. `/api/users` sudah memakai upsert role. Kolom `profiles.superadmin` tetap terisi default `'admin'` (S10) |
| `20261228000300_drop_template_storage_policy.sql` | S7 | `drop policy if exists "Allow public upload payment proof" on storage.objects` | Hampir nol, bucket targetnya tidak ada | Tidak ada |
| `20261228000400_revoke_excess_table_grants.sql` | S9 | Cabut `truncate, trigger, references, maintain` dari `anon`/`authenticated` di semua tabel `public`, ditambah default privileges role `postgres` | Rendah. PostgREST tidak memakai hak ini. Tabel baru yang dibuat role selain `postgres` tidak tercakup | Tidak ada |

Ketiganya aman dijalankan berulang dan tidak mengubah baris data. **Belum diuji**, karena Docker tidak diizinkan. Ketiga file berada di `supabase/migrations`, jadi akan ikut dijalankan oleh `supabase/tests/rls/run.sh` begitu Docker diizinkan.

## 3. S4 — `site_settings.value` (investigasi, belum ada migrasi)

### 3.1 Semua pemakaian

| Tempat | Key | Operasi | Kompatibel dengan `jsonb`? |
|---|---|---|---|
| `src/app/api/dad/register/route.ts:61` | `is_dad_open`, `web_settings` | baca: `open === true \|\| open === 'true'`, `mergeWebSettings()` | Ya, karena `jsonb true` sampai ke JS sebagai `true` |
| `src/app/(public)/daftar-dad/page.tsx:74` | `is_dad_open` | baca `=== true \|\| === 'true'` | Ya |
| `src/app/(admin)/dashboard/daftar-dad/page.tsx:123,166` | `is_dad_open` | baca `setIsRegistrationOpen(data.value)`; `upsert` boolean | Ya |
| `src/app/(admin)/dashboard/pengaturan-web/page.tsx:107,169` | keduanya | baca `Boolean(...)`, `mergeWebSettings()`; **`upsert` objek `web_settings`** | Ya. Hari ini upsert ini **gagal** karena kolomnya boolean |
| `src/app/(admin)/dashboard/layout.tsx:142`, `src/components/common/MaintenanceGuard.tsx:34`, `src/proxy.ts:75` | `web_settings` | baca, lalu `mergeWebSettings()` (non-objek berarti default) | Ya |
| DB `private.can_manage_dad()` (Migrasi B) | `web_settings` | `to_jsonb(value)` | Ya, untuk kedua tipe |
| DB policy `site_settings: *` | — | hanya kolom `key` | Ya |

**Fakta tambahan.** Tombol "Simpan" di Pengaturan Web mengirim **dua baris dalam satu upsert**, yaitu `web_settings` (objek) dan `is_dad_open`. Karena objek ditolak oleh kolom boolean, request ini gagal seluruhnya: toggle DAD di halaman Pengaturan Web juga tidak tersimpan. Toggle di halaman Pendaftar DAD tetap berjalan karena hanya mengirim boolean. Kesimpulan ini dari analisis kode dan tipe kolom. Saya belum mengujinya di produksi.

### 3.2 Rencana kompatibilitas

SQL draft. **Jangan jalankan sebelum disetujui**, dan jangan jalankan sebelum Migrasi B:

```sql
begin;
alter table public.site_settings
    alter column value type jsonb using to_jsonb(value);
commit;
```

- **Data:** `false` menjadi `jsonb false`. Tidak ada data yang hilang. Saat ini hanya ada 1 baris.
- **Lock:** `ACCESS EXCLUSIVE` sesaat pada tabel 1 baris. Request yang membaca pengaturan bisa tertunda beberapa milidetik.
- **Dampak:** Pengaturan Web mulai bisa disimpan. Maintenance, pengumuman, dan "Akses Role Admin" mulai **benar-benar berlaku**, termasuk `can_manage_dad()`. Kalau superadmin mematikan halaman DAD untuk admin, admin langsung kehilangan akses data DAD. Itu memang tujuannya, tetapi perlu diberitahukan ke admin.
- **Rollback:** hapus dulu baris non-boolean, karena konversi kembali ke boolean akan gagal untuk objek:
  ```sql
  begin;
  delete from public.site_settings where jsonb_typeof(value) <> 'boolean';
  alter table public.site_settings alter column value type boolean using (value #>> '{}')::boolean;
  commit;
  ```
  Rollback ini menghapus `web_settings`, jadi termasuk operasi destruktif.
- **Uji dulu di staging:**
  1. Simpan Pengaturan Web, lalu muat ulang dan pastikan nilainya tetap.
  2. Aktifkan maintenance `/daftar-dad`, lalu pastikan `/api/dad/register` menolak.
  3. Matikan halaman DAD untuk admin, lalu pastikan admin dialihkan dari halaman itu dan tabelnya kosong.

## 4. Supabase Auth — panduan manual

Semua di Dashboard → **Authentication**. Saya tidak mengubah apa pun di sini.

| Pengaturan | Lokasi | Rekomendasi | Dampak ke pengguna |
|---|---|---|---|
| Allow new users to sign up | Sign In / Providers → User Signups | **Matikan** | Tidak ada yang bisa mendaftar sendiri lewat `/auth/v1/signup`. Akun admin baru tetap dibuat superadmin lewat Dashboard → Pengguna (`/api/users`, memakai service role, tidak terhalang). Login akun lama tidak terpengaruh |
| Allow anonymous sign-ins | Sign In / Providers | Pastikan **mati** | Tidak ada. Aplikasi tidak memakai login anonim |
| Confirm email | Sign In / Providers → Email | **Biarkan aktif** bila sign-up tetap dibuka. Bila sign-up dimatikan, pengaruhnya kecil | `/api/users` membuat akun dengan `email_confirm: true`, jadi admin baru tidak perlu konfirmasi |
| Leaked password protection | Sign In / Providers → Email → Password security (bisa jadi hanya tersedia di paket Pro) | **Aktifkan** | Password yang pernah bocor (HaveIBeenPwned) ditolak saat membuat atau mengganti password. Login dengan password lama tetap berjalan sampai password itu diganti |
| Minimum password length | sama | Minimal 8, dan sebaiknya disamakan dengan validasi `/api/users` | Hanya berlaku untuk password baru |
| Site URL / Redirect URLs | URL Configuration | Isi hanya domain produksi dan preview resmi | Tautan reset password ke domain lain akan ditolak |
| Rate limits | Rate Limits | Biarkan default | — |

Setelah mengubah pengaturan, cek dari terminal tanpa login. Anon key memang publik, tetapi jangan tempel ke dokumen:
`curl -s "https://ujybcnivohugkynjatut.supabase.co/auth/v1/settings" -H "apikey: <anon key>"`. Hasilnya harus `"disable_signup": true`.

## 5. Status dan urutan penerapan

Status per 28 Desember 2026. "Selesai" hanya dipakai untuk hal yang sudah terbukti.

### 5.1 Sudah selesai

| Pekerjaan | Bukti |
|---|---|
| Kode remediasi di-commit dan di-push ke `main` (`d9940ce` … `230449c`) | `HEAD` = `origin/main` = `230449c` |
| Kode remediasi live di produksi sejak 2026-12-28 12:20 UTC | GitHub Deployments `Production` → `230449c` dengan status `success` (Vercel). `GET https://www.imm-kaizen.org/api/dad/register` → 405 (route ada, hanya POST) |
| Migrasi `20261210000000_security_hardening.sql` diterapkan | Audit read-only §3 |
| Migrasi A `20261228000000_profile_role_guard.sql` diterapkan seluruhnya | Audit read-only §3 |

### 5.2 Commit

| Pekerjaan | Status |
|---|---|
| Perbaikan `to_jsonb()` di Migrasi B dan audit 04 blok 6 | **Selesai**: commit `5a9a8cd`, sudah di `origin/main` |
| Draft migrasi `…0200`, `…0300`, `…0400` | Belum ter-commit |
| Dokumen audit dan rencana ini | Belum ter-commit |

### 5.3 Menunggu persetujuan (belum dijalankan)

| # | Langkah | Prasyarat | Bisa dibatalkan? |
|---|---|---|---|
| 1 | Auth: matikan sign-up, aktifkan leaked password protection (§4) | — | Ya, dari dashboard |
| 2 | Migrasi B `…0100` (§7) | Perbaikan `to_jsonb` sudah ter-commit; pre-flight §7.2 lulus | Ya, dengan SQL pemulihan §7.5 |
| 3 | Uji pasca-B (§6 dan §7.6) | Langkah 2 | — |
| 4 | Migrasi `…0300` (S7) | — (boleh sebelum atau sesudah B) | Ya, dengan membuat ulang policy (tidak disarankan) |
| 5 | Migrasi `…0200` (S1, S6) | Langkah 1 | Ya, `grant execute … to public` lalu `create or replace` versi lama |
| 6 | Migrasi `…0400` (S9) | — | Ya, `grant …` kembali |
| 7 | S4: ubah `site_settings.value` ke `jsonb` | Langkah 2, uji di staging, admin sudah diberi tahu | Ya, tetapi destruktif untuk `web_settings` (§3.2) |
| 8 | Bersihkan file DAD tanpa pemilik (S5) | Daftar ditinjau panitia | **Tidak bisa dibatalkan** |
| 9 | Jalankan ulang audit read-only | Semua langkah di atas | — |

Setelah Migrasi B diterapkan, **jangan rollback Vercel ke deploy sebelum `e56d5e3`**. Form DAD lama melakukan insert langsung dari browser, dan setelah B insert itu ditolak.

Jalankan setiap migrasi per file. Jangan menempel beberapa file sekaligus ke SQL Editor.

## 6. Checklist pengujian setelah deployment

**Setelah Migrasi B (langkah 4):**
- [ ] Buka DAD sementara di preview atau staging. Satu pendaftaran lengkap (foto + PDF) masuk, dan nama kedua file berbentuk UUID.
- [ ] DAD ditutup → `POST /api/dad/register` mengembalikan 403. Insert langsung lewat REST dengan anon key → ditolak (`42501`).
- [ ] Upload langsung ke `dad_photos` atau `dad_payments` dengan anon key → ditolak.
- [ ] URL publik lama `…/object/public/dad_photos/…` → 400, karena bucket sudah private.
- [ ] Dashboard Pendaftar DAD: foto lama dan baru tampil, bukti bayar terbuka, ID card terbentuk, ekspor CSV dan ZIP berjalan.
- [ ] Hapus pendaftar uji → baris dan kedua filenya hilang.
- [ ] Toggle Buka/Tutup DAD dari halaman Pendaftar DAD berjalan untuk admin dan superadmin.
- [ ] Upload gambar berita dan pengurus oleh admin tetap berjalan (policy `app buckets`).

**Setelah `…0200`:**
- [ ] Superadmin membuat akun admin baru lewat Dashboard → Pengguna. Akun bisa login dengan role yang benar.
- [ ] Security Advisor tidak lagi menampilkan lint 0011, 0028, dan 0029 untuk `handle_new_user`.

**Setelah `…0300` dan `…0400`:**
- [ ] Halaman publik (berita, pengurus, agenda, aspirasi) tetap tampil. Kirim aspirasi tetap berhasil.
- [ ] Policy `Allow public upload payment proof` tidak ada lagi di `pg_policies`.

**Setelah S4:**
- [ ] Checklist §3.2.

**Penutup:**
- [ ] Jalankan ulang audit read-only lewat MCP dan bandingkan dengan `SUPABASE_SECURITY_AUDIT.md`.

## 7. Paket eksekusi Migrasi B

Semua blok di bagian ini dijalankan di SQL Editor (role `postgres`). Blok pemeriksaan hanya `SELECT`, atau dibungkus `begin … rollback`.

### 7.1 SQL final

Jalankan **isi lengkap** `supabase/migrations/20261228000100_dad_server_registration.sql` dari commit `5a9a8cd` (atau commit yang lebih baru), dalam satu kali run. Salin isinya dari GitHub (`main`) atau dari repo lokal yang sudah sinkron. Isi file tidak disalin ulang ke dokumen ini supaya tidak ada dua versi yang bisa berbeda.

Untuk memastikan file yang Anda salin sama persis dengan yang ada di commit: `git rev-parse --short=12 HEAD:supabase/migrations/20261228000100_dad_server_registration.sql` harus bernilai `c6ff082b2b46`. Ciri versi yang benar: `can_manage_dad()` berisi `jsonb_typeof(to_jsonb(s.value)) = 'object'`. **Jangan** jalankan versi yang masih berisi `s.value -> 'adminPages'`: itu versi lama yang gagal dengan error `42883`.

File ini membungkus semua perubahan dalam `begin … commit`. Kalau satu perintah gagal, seluruh migrasi batal.

### 7.2 Pre-flight checklist

- [ ] Perbaikan `to_jsonb` sudah ter-commit dan ter-push. File yang Anda salin berasal dari commit itu.
- [ ] Produksi memakai `230449c` atau commit yang lebih baru (§5.1).
- [ ] `is_dad_open = false`, sehingga tidak ada pendaftar yang sedang mengisi form.
- [ ] Hasil blok 7.3 sesuai dengan harapan di setiap baris.
- [ ] Hasil blok 7.3 sudah disimpan, misalnya sebagai screenshot, sebagai pembanding.
- [ ] Ada orang yang siap menguji dashboard sesudahnya (§7.6).

### 7.3 Pemeriksaan sebelum migrasi (read-only)

```sql
select
  (select count(*) from (select bukti_pembayaran_path from public.dad_registrations
     where bukti_pembayaran_path is not null group by 1 having count(*) > 1) d)      as dup_bukti,        -- harus 0
  (select data_type from information_schema.columns
     where table_schema = 'public' and table_name = 'site_settings' and column_name = 'value') as value_type, -- boolean
  (select public from storage.buckets where id = 'dad_photos')                        as dad_photos_public, -- true
  (select public from storage.buckets where id = 'dad_payments')                      as dad_payments_public, -- false
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'can_manage_dad')                    as can_manage_dad,   -- 0
  has_table_privilege('anon', 'public.dad_registrations', 'insert')                   as anon_insert,      -- true
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'dad_registrations')                 as dad_policies,     -- 4 policy, termasuk "public register"
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'storage' and tablename = 'objects')                          as storage_policies; -- 6 policy, termasuk "dad buckets: public upload" (5 bila …0300 sudah dijalankan)
```

Kalau ada nilai yang berbeda dari komentar, **hentikan** dan laporkan sebelum menjalankan migrasi.

### 7.4 Pemeriksaan sesudah migrasi

Struktur (read-only):

```sql
select
  (select public from storage.buckets where id = 'dad_photos')                        as dad_photos_public, -- false
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'can_manage_dad')                    as can_manage_dad,   -- 1
  (select count(*) from pg_indexes where indexname = 'dad_registrations_bukti_path_key') as bukti_index,   -- 1
  has_table_privilege('anon', 'public.dad_registrations', 'insert')                   as anon_insert,      -- false
  has_table_privilege('authenticated', 'public.dad_registrations', 'insert')          as auth_insert,      -- false
  has_table_privilege('service_role', 'public.dad_registrations', 'insert')           as service_insert,   -- true
  (select string_agg(policyname, ' | ' order by policyname) from pg_policies
     where schemaname = 'public' and tablename = 'dad_registrations')                 as dad_policies,     -- admin read | admin update | admin delete
  (select count(*) from pg_policies where schemaname = 'storage'
     and policyname = 'dad buckets: public upload')                                   as public_upload,    -- 0
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'site_settings'
     and policyname in ('site_settings: insert', 'site_settings: update')
     and coalesce(with_check, '') like '%can_manage_dad%')                            as settings_policies; -- 2
```

Simulasi hak akses. Bloknya diakhiri `rollback`, jadi tidak ada yang tersimpan:

```sql
-- anon: harus false dan 0
begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select private.can_manage_dad() as anon_can, (select count(*) from public.dad_registrations) as anon_rows;
rollback;

-- admin sah: harus true dan jumlah baris = jumlah pendaftar
begin;
select set_config('request.jwt.claims',
  json_build_object('role', 'authenticated',
                    'sub', (select p.id from public.profiles p join auth.users u on u.id = p.id
                           where lower(p.role) = 'admin' and (u.banned_until is null or u.banned_until <= now())
                           order by p.id limit 1))::text, true);
set local role authenticated;
select private.can_manage_dad() as admin_can, (select count(*) from public.dad_registrations) as admin_rows;
rollback;

-- akun tanpa role (mis. hasil sign-up): harus false dan 0
begin;
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}', true);
set local role authenticated;
select private.can_manage_dad() as norole_can, (select count(*) from public.dad_registrations) as norole_rows;
rollback;
```

### 7.5 Pemulihan

- **Migrasi gagal di tengah:** tidak perlu tindakan apa pun. `begin … commit` membatalkan semuanya. Jalankan 7.3 lagi dan pastikan hasilnya masih sama dengan sebelum migrasi. Lalu laporkan pesan error-nya.
- **Migrasi berhasil, tetapi dashboard atau alur admin rusak:** jangan langsung kembali ke kondisi lama. Kondisi lama berarti foto publik dan insert anon terbuka lagi. Urutannya:
  1. Catat gejalanya.
  2. Pastikan DAD tetap tertutup.
  3. Perbaiki di kode atau di policy yang spesifik.
- **Kalau tetap harus kembali ke kondisi sebelum B,** jalankan blok ini. Ini **membuka kembali** insert anon dan membuat `dad_photos` publik, jadi pakai hanya bila benar-benar perlu. Policy-nya sama persis dengan yang tercatat di audit:

```sql
begin;
update storage.buckets set public = true where id = 'dad_photos';

drop policy if exists "dad buckets: admin read" on storage.objects;
drop policy if exists "dad buckets: admin delete" on storage.objects;
drop policy if exists "app buckets: admin read" on storage.objects;
drop policy if exists "app buckets: admin upload" on storage.objects;
drop policy if exists "app buckets: admin update" on storage.objects;
drop policy if exists "app buckets: admin delete" on storage.objects;

create policy "app buckets: admin read" on storage.objects for select to authenticated
  using (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "app buckets: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "app buckets: admin update" on storage.objects for update to authenticated
  using (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()))
  with check (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "app buckets: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = any (array['alumni_photos','pengurus_photos','ekowir_images','organization-assets','news_images','dad_photos','dad_payments']) and (select private.is_admin()));
create policy "dad buckets: public upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = any (array['dad_photos','dad_payments']) and position('/' in name) = 0);

drop policy if exists "dad_registrations: admin read" on public.dad_registrations;
drop policy if exists "dad_registrations: admin update" on public.dad_registrations;
drop policy if exists "dad_registrations: admin delete" on public.dad_registrations;
create policy "dad_registrations: admin read" on public.dad_registrations for select to authenticated
  using ((select private.is_admin()));
create policy "dad_registrations: admin update" on public.dad_registrations for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "dad_registrations: admin delete" on public.dad_registrations for delete to authenticated
  using ((select private.is_admin()));
create policy "dad_registrations: public register" on public.dad_registrations for insert to anon, authenticated
  with check ((select private.is_admin()) or ((status is null or status = 'pending')
    and (foto_url is null or foto_url like 'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/%')
    and (bukti_pembayaran_path is null or bukti_pembayaran_path ~ '^[A-Za-z0-9._-]+$')));
grant insert on public.dad_registrations to anon, authenticated;

drop policy if exists "site_settings: insert" on public.site_settings;
drop policy if exists "site_settings: update" on public.site_settings;
create policy "site_settings: insert" on public.site_settings for insert to authenticated
  with check ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'));
create policy "site_settings: update" on public.site_settings for update to authenticated
  using ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'))
  with check ((select private.is_superadmin()) or ((select private.is_admin()) and key = 'is_dad_open'));
commit;
```

Bagian yang sengaja tidak dikembalikan, karena aman dibiarkan:
- index `dad_registrations_bukti_path_key`;
- fungsi `private.can_manage_dad()`, yang tidak dipakai lagi setelah rollback.

Kode yang sekarang live tetap berjalan dengan kondisi lama, karena memakai service role dan signed URL.

### 7.6 Checklist uji keamanan dan dashboard

Lakukan setelah 7.4 lulus. Langkah yang menulis data, yaitu membuka DAD dan mendaftar uji, akan membuat baris dan file sungguhan di produksi. Hapus lewat dashboard sesudahnya, atau lakukan di staging.

- [ ] **Akses anonim** (anon key, tanpa login, dari terminal; jangan tempel key ke dokumen):
  - `POST /rest/v1/dad_registrations` → 401/403 (`42501`);
  - upload ke `/storage/v1/object/dad_photos/x.jpg` → ditolak;
  - `GET /rest/v1/dad_registrations?select=id` → `[]`;
  - URL foto publik lama → 400.
- [ ] **DAD ditutup:** `POST https://www.imm-kaizen.org/api/dad/register` dengan `step: prepare` → 403.
- [ ] **Dashboard admin dan superadmin:**
  - daftar pendaftar tampil (42 baris);
  - foto lama tampil lewat signed URL;
  - bukti bayar terbuka;
  - ubah status berhasil;
  - toggle Buka/Tutup DAD berhasil.
- [ ] **ID card:** terbentuk dengan foto untuk satu pendaftar lama.
- [ ] **Ekspor:** CSV terbuka tanpa formula aktif; ZIP berisi foto dan bukti.
- [ ] **Pendaftaran uji** (opsional, perlu membuka DAD sementara):
  - satu pendaftaran lengkap berhasil;
  - nama kedua file berbentuk UUID;
  - foto tampil di dashboard;
  - kemudian hapus pendaftar uji itu, lalu pastikan baris dan kedua filenya hilang;
  - setelah selesai, tutup DAD lagi.
- [ ] **Regresi:** admin bisa mengunggah gambar berita dan foto pengurus.
- [ ] Jalankan `get_advisors(security)` lewat MCP read-only. Tidak boleh ada temuan baru.
