-- Uji SEBELUM Migrasi B (fixture = kondisi produksi saat ini).
-- Membuktikan kode yang sudah live (service role + signed upload URL) berjalan tanpa B,
-- dan mencatat celah yang ditutup B. Nama uji diawali "pra-B".
\set S '00000000-0000-0000-0000-0000000000a1'
\set A '00000000-0000-0000-0000-0000000000a2'
\set N '00000000-0000-0000-0000-0000000000a3'

select t.chk('pra-B: can_manage_dad belum ada', (select count(*)::text from pg_proc where proname = 'can_manage_dad'), '0');
select t.chk('pra-B kompatibel: service_role insert pendaftar (/api/dad/register)', t.as_role('service_role', null,
    'insert into public.dad_registrations (nama_lengkap, asal, tempat_tanggal_lahir, alamat_sekarang, prodi) values (''x'',''x'',''x'',''x'',''x'') returning 1'), '1');
select t.chk('pra-B kompatibel: service_role upload dad (signed upload URL)', t.as_role('service_role', null,
    'insert into storage.objects (bucket_id, name) values (''dad_photos'', ''b.jpg'') returning 1'), '1');
select t.chk('pra-B kompatibel: admin baca file dad (signed URL dashboard)', t.as_role('authenticated', :'A',
    'select count(*)::text from storage.objects where bucket_id like ''dad_%'''), '4');
select t.chk('pra-B kompatibel: admin baca pendaftar', t.as_role('authenticated', :'A', 'select count(*)::text from public.dad_registrations'), '2');
select t.chk('pra-B kompatibel: admin hapus file dad', t.as_role('authenticated', :'A',
    'with d as (delete from storage.objects where bucket_id like ''dad_%'' returning 1) select count(*)::text from d'), '4');
select t.chk('pra-B kompatibel: admin toggle is_dad_open', t.as_role('authenticated', :'A',
    'with u as (update public.site_settings set value = (not (value::text)::boolean)::text::boolean where key = ''is_dad_open'' returning 1) select count(*)::text from u'), '1');
-- Celah yang ditutup B (nilai di bawah = keadaan rentan saat ini)
select t.chk('pra-B rentan: anon insert pendaftar walau DAD tutup', t.as_role('anon', null,
    'insert into public.dad_registrations (nama_lengkap, asal, tempat_tanggal_lahir, alamat_sekarang, prodi) values (''x'',''x'',''x'',''x'',''x'') returning 1'), '1');
select t.chk('pra-B rentan: anon upload ke dad_photos', t.as_role('anon', null,
    'insert into storage.objects (bucket_id, name) values (''dad_photos'', ''spam.jpg'') returning 1'), '1');
select t.chk('pra-B rentan: akun tanpa role upload ke dad_payments', t.as_role('authenticated', :'N',
    'insert into storage.objects (bucket_id, name) values (''dad_payments'', ''spam.pdf'') returning 1'), '1');
select t.chk('pra-B: anon tetap tidak bisa membaca pendaftar', t.as_role('anon', null, 'select count(*)::text from public.dad_registrations'), '0');
select t.chk('pra-B: dad_photos publik', (select public::text from storage.buckets where id = 'dad_photos'), 'true');
