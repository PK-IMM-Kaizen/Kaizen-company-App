-- Hanya untuk varian produksi (boolean): baris web_settings objek tidak bisa disimpan (temuan S4),
-- dan can_manage_dad tetap jalan (tidak error 42883).
\set A '00000000-0000-0000-0000-0000000000a2'
select t.chk('boolean: tipe kolom value', (select data_type from information_schema.columns where table_name = 'site_settings' and column_name = 'value'), 'boolean');
select t.chk('boolean: simpan web_settings objek ditolak (S4)', t.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1',
    'insert into public.site_settings (key, value) values (''web_settings'', ''{"adminPages":{}}'') returning 1'), 'ERR:22P02');
insert into public.site_settings (key, value) values ('web_settings', false);
select t.chk('boolean: web_settings bernilai boolean -> admin (default, tanpa error)', t.as_role('authenticated', :'A', 'select private.can_manage_dad()::text'), 'true');
delete from public.site_settings where key = 'web_settings';
