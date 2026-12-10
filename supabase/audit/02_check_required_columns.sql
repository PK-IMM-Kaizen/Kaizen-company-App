-- READ-ONLY. Jalankan di Supabase -> SQL Editor. Tidak mengubah apa pun.
-- Memeriksa kolom yang dibutuhkan migrasi 20261210000000_security_hardening.sql.

-- 1. Kolom wajib: ada = true / false
select r.tbl as tabel, r.col as kolom,
       exists (
           select 1 from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = r.tbl and c.column_name = r.col
       ) as ada
from (values
    ('profiles', 'id'), ('profiles', 'role'),
    ('news', 'status'),
    ('aspirations', 'status'), ('aspirations', 'admin_note'),
    ('dad_registrations', 'status'), ('dad_registrations', 'foto_url'),
    ('dad_registrations', 'bukti_pembayaran_path'),
    ('site_settings', 'key'),
    ('agendas', 'id'), ('pengurus', 'id'), ('divisions', 'id'), ('alumni', 'id'),
    ('products', 'id'), ('organization_profile', 'id'), ('system_logs', 'id')
) as r(tbl, col)
order by ada, tabel, kolom;

-- 2. Semua kolom di tabel yang memakai status (untuk melihat nama kolom sebenarnya)
select table_name as tabel, column_name as kolom, data_type as tipe, column_default as bawaan
from information_schema.columns
where table_schema = 'public' and table_name in ('news', 'aspirations', 'dad_registrations')
order by table_name, ordinal_position;

-- 3. Memastikan migrasi yang gagal tidak meninggalkan perubahan (harus: null)
select to_regnamespace('private') as schema_private;
