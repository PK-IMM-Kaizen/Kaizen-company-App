-- =============================================================================
-- READ-ONLY. Paparan data pribadi DAD di Storage. Jalankan per blok di Supabase SQL Editor.
-- Tidak menghapus apa pun. Hasil berisi nama file (UUID), bukan isi file.
-- =============================================================================

-- 1. Status bucket DAD. Target: public = false untuk keduanya (setelah migrasi 20261228000100).
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id in ('dad_photos', 'dad_payments');

-- 2. Policy storage yang menyebut bucket DAD, atau yang tidak dibatasi bucket sama sekali.
--    Waspadai policy untuk role anon/public, dan policy SELECT dengan qual 'true'.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and (coalesce(qual, '') || coalesce(with_check, '') ~ 'dad_' or coalesce(qual, '') || coalesce(with_check, '') !~ 'bucket_id')
order by policyname;

-- 3. File yatim: objek di bucket DAD yang tidak dirujuk baris pendaftar mana pun
--    (pendaftaran gagal / ditinggalkan, atau pendaftar yang dihapus sebelum perbaikan ini).
--    foto_url lama berisi URL penuh, yang baru hanya nama objek: keduanya dicocokkan.
select o.bucket_id, o.name, o.created_at, (o.metadata ->> 'size')::bigint as size_bytes
from storage.objects o
where o.bucket_id in ('dad_photos', 'dad_payments')
  and not exists (
      select 1 from public.dad_registrations r
      where (o.bucket_id = 'dad_photos' and (r.foto_url = o.name or r.foto_url like '%/' || o.name))
         or (o.bucket_id = 'dad_payments' and r.bukti_pembayaran_path = o.name)
  )
order by o.created_at;

-- 4. Nama file lama yang memuat nama pendaftar (bukan pola <uuid>.<ext>): nama orang bisa
--    terbaca dari URL. Hanya ditampilkan jumlahnya.
select bucket_id, count(*) as non_uuid_names
from storage.objects
where bucket_id in ('dad_photos', 'dad_payments')
  and name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$'
group by bucket_id;

-- 5. Duplikat bukti_pembayaran_path (membuat migrasi 20261228000100 gagal di unique index).
select bukti_pembayaran_path, count(*)
from public.dad_registrations
where bukti_pembayaran_path is not null
group by 1 having count(*) > 1;

-- 6. Tipe kolom site_settings.value dan isi tiap key. Bila data_type = boolean, baris
--    web_settings tidak bisa menyimpan objek pengaturan (maintenance, Akses Role Admin, pengumuman).
select column_name, data_type, udt_name, column_default, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'site_settings'
order by ordinal_position;
select key, pg_typeof(value) as value_type, left(value::text, 200) as value_preview
from public.site_settings order by key;
