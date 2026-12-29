# Paket eksekusi produksi pasca-Migrasi B

Disiapkan 29 Des 2026. Semua langkah dijalankan sendiri oleh superadmin. Claude hanya punya akses read-only.

**Status 29 Des 2026: langkah 1–5 dan S5 selesai dan lulus V0 (§11). V1 selesai dan diterima ([DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md) §10–§11); 14 objek kelas A menunggu keputusan panitia; backup lokal dipertahankan.**

Urutan: **Auth → 0300 → 0400 → 0200 → 0500 → S5 → V1**. Satu langkah selesai dan terverifikasi dulu, baru lanjut ke berikutnya.

## 0. Sebelum mulai

1. Pastikan `HEAD` di `main` sudah memuat file migrasi dan rollback. Jalankan isi file dari repo, jangan dari salinan lain.
2. Buka SQL Editor project `imm-kaizen-dashboard` (`ujybcnivohugkynjatut`) dengan **New query** kosong.
3. Jalankan query **V0** (§7) dan cocokkan dengan kolom "Awal" di tabel §7. Bila ada yang berbeda, **berhenti**: produksi sudah berubah sejak paket ini dibuat.

**Dependensi** (diperiksa MCP read-only, 29 Des 2026):

- Postgres 17.11. `MAINTAIN` di 0400 valid; di Postgres 16 ke bawah kata kunci ini tidak ada.
- `handle_new_user`, `site_settings`, dan ke-12 tabel `public` dimiliki `postgres`. SQL Editor berjalan sebagai `postgres`, jadi boleh mengubah semuanya.
- Tidak ada index, trigger, view, publication, atau fungsi SQL-body yang bergantung pada `site_settings.value`. `private.can_manage_dad()` memakai `to_jsonb(value)` (Migrasi B), sehingga berlaku untuk kedua tipe.
- Event trigger `pgrst_ddl_watch` aktif. PostgREST memuat ulang cache schema sendiri setelah 0500.
- 0300, 0400, 0200, dan 0500 tidak saling bergantung. 0200 hanya butuh Migrasi A, dan 0500 hanya butuh Migrasi B; keduanya sudah diterapkan. Urutan di atas dipilih dari yang paling kecil dampaknya.

## 1. Auth (Dashboard, bukan SQL)

| Pengaturan | Lokasi | Nilai baru |
|---|---|---|
| Allow new users to sign up | Authentication → Sign In / Providers → User Signups | **Off** |
| Leaked password protection | Authentication → Sign In / Providers → Email → Password security | **On**. Bila tidak tersedia, kemungkinan karena paket Free. Catat saja, lalu lanjut |

**Dampak.** Akun baru tetap bisa dibuat superadmin lewat Dashboard → Pengguna (`/api/users`, memakai `admin.createUser`). `src/` tidak pernah memanggil `signUp`. Login akun lama tidak terpengaruh.

**PASS bila:**

- `curl -s https://ujybcnivohugkynjatut.supabase.co/auth/v1/settings -H "apikey: <anon key>"` menunjukkan `"disable_signup": true`.
- Login admin dan superadmin di `https://www.imm-kaizen.org/login` tetap berhasil.

**Rollback:** kembalikan toggle di Dashboard.

## 2–5. Migrasi

Untuk setiap migrasi:

1. Tempel **seluruh isi satu file** ke SQL Editor.
2. Jalankan sekali.
3. Pastikan muncul "Success. No rows returned".
4. Jalankan V0 dan cocokkan dengan kolom langkah itu di §7.

| Langkah | File | Isi | Bila gagal di tengah |
|---|---|---|---|
| 2 | `supabase/migrations/20261228000300_drop_template_storage_policy.sql` | Hapus policy `Allow public upload payment proof` (bucket targetnya tidak ada) | Satu pernyataan, atomik: gagal berarti tidak ada yang berubah |
| 3 | `supabase/migrations/20261228000400_revoke_excess_table_grants.sql` | Cabut TRUNCATE/TRIGGER/REFERENCES/MAINTAIN dari anon/authenticated, plus default privileges `postgres` | Dibungkus `begin/commit`: gagal berarti semuanya batal |
| 4 | `supabase/migrations/20261228000200_harden_handle_new_user.sql` | `handle_new_user` tidak mengisi role, `search_path=''`, EXECUTE dicabut | Sama, `begin/commit` |
| 5 | `supabase/migrations/20261228000500_site_settings_jsonb.sql` | `site_settings.value` boolean → jsonb | Sama, `begin/commit`. Lock sesaat pada tabel 1 baris |

**Gagal di tengah.** Bila SQL Editor menampilkan error:

1. Salin pesan error (tanpa data pribadi).
2. Jalankan V0. Karena transaksi batal, nilainya harus masih sama dengan kolom langkah **sebelumnya**.
3. Jangan menjalankan ulang sebagian file, dan jangan lanjut ke langkah berikutnya.
4. Bila V0 menunjukkan perubahan sebagian (tidak seharusnya terjadi), jalankan rollback langkah itu lalu cocokkan V0 lagi.

Semua migrasi aman dijalankan ulang. Bila langkah yang sama diulang setelah berhasil, tidak ada yang berubah.

### Pemberitahuan admin sebelum langkah 5

> Setelah pembaruan ini, halaman **Pengaturan Web** akhirnya bisa disimpan. Sebelumnya setiap Simpan gagal tanpa disadari. Pengaturan yang disimpan **langsung berlaku**:
>
> - mode maintenance per halaman dan global;
> - pengumuman;
> - **Akses Role Admin**. Bila halaman Pendaftar DAD dimatikan untuk admin, admin langsung tidak bisa melihat data dan file DAD, dan tidak bisa membuka atau menutup pendaftaran.
>
> Nilai bawaan saat pertama dibuka: semua halaman aktif, maintenance mati, pengumuman mati. Simpan pertama tanpa mengubah toggle tidak mengubah perilaku situs.

## 6. Pemeriksaan website

| Setelah | Pemeriksaan | PASS |
|---|---|---|
| Setiap langkah | Buka `/`, `/berita`, `/daftar-dad` tanpa login | Halaman tampil; `/daftar-dad` tetap menyatakan pendaftaran tutup |
| Setiap langkah | Login admin → Pendaftar DAD | 42 peserta, foto tampil, console tanpa error |
| 2 (0300) | Superadmin unggah gambar ke draft berita, lalu hapus. Opsional: menulis ke produksi | Unggah berhasil |
| 4 (0200) | Superadmin → Pengguna: daftar akun tampil | Daftar tampil. Membuat akun uji itu opsional dan menulis ke produksi; alurnya sudah teruji lokal |
| 5 (0500) | Superadmin → Pengaturan Web → Simpan tanpa mengubah apa pun, lalu muat ulang | Toast sukses, dan nilai tetap sama setelah dimuat ulang. Ini membuat baris `web_settings`, sesuai tujuan migrasi |
| 5 (0500) | Lalu login admin → Pendaftar DAD | Tetap 42 peserta (Akses Role Admin bawaan: aktif) |

## 7. Query verifikasi V0 (read-only)

```sql
select
  (select count(*) from pg_policies where schemaname = 'storage' and policyname = 'Allow public upload payment proof') as s7_template_policy,
  (select count(*) from pg_policies where schemaname = 'storage') as storage_policies,
  (select count(*) from storage.buckets where id = 'nama_bucket_kamu') as s7_bucket,
  (select count(*) from pg_class c, aclexplode(c.relacl) a where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and a.grantee in ('anon'::regrole, 'authenticated'::regrole) and a.privilege_type in ('TRUNCATE','TRIGGER','REFERENCES','MAINTAIN')) as s9_excess,
  (select count(*) from pg_class c, aclexplode(c.relacl) a where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and a.privilege_type in ('SELECT','INSERT','UPDATE','DELETE')) as crud_grants,
  (select count(*) from pg_default_acl d, aclexplode(d.defaclacl) a where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype = 'r' and a.grantee in ('anon'::regrole, 'authenticated'::regrole) and a.privilege_type in ('TRUNCATE','TRIGGER','REFERENCES','MAINTAIN')) as s9_defacl_excess,
  (select coalesce(array_to_string(proconfig, ','), '<none>') from pg_proc where oid = 'public.handle_new_user()'::regprocedure) as s1_search_path,
  (select prosrc ~* 'role' from pg_proc where oid = 'public.handle_new_user()'::regprocedure) as s1_sets_role,
  has_function_privilege('anon', 'public.handle_new_user()', 'execute') as s1_anon_exec,
  has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') as s1_auth_exec,
  (select tgenabled from pg_trigger where tgname = 'on_auth_user_created') as s1_trigger,
  (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'site_settings' and column_name = 'value') as s4_type,
  (select string_agg(key || '=' || value::text, ',' order by key) from public.site_settings) as s4_rows,
  (select count(*) from public.dad_registrations) as dad_rows,
  (select count(*) from storage.objects where bucket_id in ('dad_photos','dad_payments')) as dad_objects,
  (select count(*) from public.profiles where role in ('admin','superadmin')) as dashboard_accounts;
```

Kolom "Awal" diambil dari MCP read-only pada 29 Des 2026. Sel yang **tebal** adalah nilai yang berubah pada langkah itu. Nilai lain harus tetap.

| Kolom | Awal | Setelah 2 (0300) | Setelah 3 (0400) | Setelah 4 (0200) | Setelah 5 (0500) |
|---|---|---|---|---|---|
| `s7_template_policy` | 1 | **0** | 0 | 0 | 0 |
| `storage_policies` | 7 | **6** | 6 | 6 | 6 |
| `s7_bucket` | 0 | 0 | 0 | 0 | 0 |
| `s9_excess` | 96 | 96 | **0** | 0 | 0 |
| `crud_grants` | 180 | 180 | 180 | 180 | 180 |
| `s9_defacl_excess` | 8 | 8 | **0** | 0 | 0 |
| `s1_search_path` | `<none>` | `<none>` | `<none>` | **`search_path=""`** | `search_path=""` |
| `s1_sets_role` | true | true | true | **false** | false |
| `s1_anon_exec` | true | true | true | **false** | false |
| `s1_auth_exec` | true | true | true | **false** | false |
| `s1_trigger` | O | O | O | O | O |
| `s4_type` | boolean | boolean | boolean | boolean | **jsonb** |
| `s4_rows` | `is_dad_open=false` | sama | sama | sama | sama, sampai Simpan pertama di Pengaturan Web |
| `dad_rows` / `dad_objects` / `dashboard_accounts` | 42 / 155 / 2 (98 sesudah S5) | sama | sama | sama | sama |

**FAIL** bila ada nilai yang tidak sesuai tabel. Jalankan rollback langkah itu (§8), lalu laporkan.

## 8. Rollback

Jalankan rollback hanya bila V0 atau pemeriksaan §6 gagal **karena** langkah itu. Rollback dijalankan dengan urutan terbalik. Setelahnya, V0 harus sama dengan kolom langkah sebelumnya.

| Langkah | File | Data hilang? | Gejala yang membenarkan rollback |
|---|---|---|---|
| 5 | `supabase/rollback/20261228000500_down.sql` | Tidak. `web_settings` disalin ke `private.site_settings_rollback_backup` (tidak terbaca anon/authenticated) sebelum kolom kembali boolean | Pengaturan atau toggle DAD error, halaman publik error membaca pengaturan |
| 4 | `supabase/rollback/20261228000200_down.sql` | Tidak | Pembuatan akun di Dashboard → Pengguna gagal |
| 3 | `supabase/rollback/20261228000400_down.sql` | Tidak | Fitur dashboard apa pun gagal dengan `permission denied` |
| 2 | `supabase/rollback/20261228000300_down.sql` | Tidak | Tidak ada yang realistis; policy ini tidak dipakai. Membuatnya ulang tidak disarankan |
| 1 | Toggle Dashboard | Tidak | Login atau pembuatan akun gagal |

Semua rollback teruji lokal. Setelah 0500 → 0200 dibalik, keadaan identik dengan sebelum migrasi, ditambah tabel backup.

## 9. S5 dan V1 (sesudah langkah 1–5)

1. **S5**: keputusan sudah ada, verifikasi dan backup sudah selesai ([DAD_ORPHAN_RECONCILIATION.md](DAD_ORPHAN_RECONCILIATION.md) §4.1–§5). Hapus 57 objek dengan `scripts/dad-orphan-delete.mjs delete`. Hanya bisa dipulihkan dari backup.
2. **V1**: `plan`, `verify`, dan `backup` sudah dijalankan 29 Des 2026 (semuanya baca saja). Ikuti [DAD_STORAGE_RENAME_V1.md](DAD_STORAGE_RENAME_V1.md) §6: `copy` → `apply` → `cleanup`, masing-masing dengan persetujuan sendiri.
3. **Audit akhir**: V0 ditambah §7.4 `SUPABASE_REMEDIATION_PLAN.md`, dan `get_advisors(security)`. Yang diharapkan: lint `handle_new_user` hilang. Leaked password hilang bila langkah 1 berhasil mengaktifkannya.

## 10. Bukti uji di balik paket ini

| Uji | Hasil | Batas |
|---|---|---|
| `bash supabase/tests/post_b/run.sh` | 58 / 0: pra-migrasi, 0300–0500 dua kali, rollback identik, backup 0500 | Postgres polos; tanpa PostgREST dan Auth API |
| `bash supabase/tests/migration_b/run.sh`, `bash supabase/tests/rls/run.sh` | 152 / 0, AFTER 123 / 0 | Sama |
| `bash supabase/tests/storage_v1/run.sh` | V1 22 / 22, S5 9 / 9: skrip lewat storage-js dan postgrest-js asli ke `storage-api:v1.112.34` dan `postgrest:v16.8` lokal | Versi Storage hosted bisa berbeda. Mode baca V1 (`plan`, `verify`, `backup`) sudah berjalan ke produksi; mode tulis belum |
| `npm test` | 38 / 0 | — |

## 11. Hasil eksekusi produksi (29 Des 2026)

Setiap langkah dijalankan superadmin, lalu diverifikasi Claude dengan V0 lewat MCP read-only.

| Langkah | Hasil | Bukti |
|---|---|---|
| 1 Auth | **Lulus**, dengan satu pengecualian | `GET /auth/v1/settings`: `disable_signup: true`. Toggle lain (manual linking, anonymous, Confirm email) tidak berubah. Leaked password protection **tidak tersedia** di paket Free ("Only available on Pro plan and above"); advisor `auth_leaked_password_protection` tetap ada sebagai risiko diterima |
| 2 0300 | **Lulus** | `s7_template_policy` 0, `storage_policies` 6, nilai lain tetap |
| 3 0400 | **Lulus** | `s9_excess` 0, `s9_defacl_excess` 0, `crud_grants` 180. REST anon: `site_settings` dan `news` 200, `dad_registrations` `[]` |
| 4 0200 | **Lulus** | `search_path=""`, `sets_role` false, anon/auth exec false, trigger `O`. RPC anon `handle_new_user` ditolak `PGRST202`. Advisor: 3 lint `handle_new_user` hilang |
| 5 0500 | **Lulus** | `s4_type` jsonb. Simpan di Pengaturan Web (superadmin, tanpa mengubah toggle): toast sukses, nilai sama setelah reload, baris `web_settings` terbentuk (11/11 halaman publik dan 9/9 halaman admin aktif, maintenance dan pengumuman mati), 1 entri `system_logs` bertipe settings. `is_dad_open` tetap false |
| S5 | **Lulus** | 57 objek dihapus, 14 kelas A tetap, `dad_objects` 98 ([DAD_ORPHAN_RECONCILIATION.md](DAD_ORPHAN_RECONCILIATION.md) §6) |

Sesudah semua langkah: 42 pendaftar (semua `pending`), 98 objek DAD, 2 akun dashboard, semua halaman publik 200. Belum diuji: membuka halaman Pendaftar DAD dengan akun ber-role **admin** (bukan superadmin), dan membuat akun baru lewat Dashboard → Pengguna (keduanya menulis atau butuh login akun lain).
