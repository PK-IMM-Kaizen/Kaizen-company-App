-- =============================================================================
-- S4 (audit SUPABASE_SECURITY_AUDIT.md, rencana §3): site_settings.value boolean -> jsonb
-- =============================================================================
-- DRAFT — belum disetujui. Jalankan manual di SQL Editor hanya setelah disetujui.
--
-- Kondisi produksi (MCP read-only 28 Des 2026): kolom value bertipe boolean, satu baris
-- (is_dad_open = false). Pengaturan Web meng-upsert objek web_settings ke kolom ini, sehingga
-- setiap Simpan gagal: maintenance, pengumuman, dan "Akses Role Admin" tidak pernah tersimpan.
--
-- Perbaikan: ubah tipe ke jsonb. false menjadi jsonb false; tidak ada data hilang.
-- Semua pembaca di kode sudah menerima jsonb (rencana §3.1). private.can_manage_dad()
-- memakai to_jsonb(value), jadi berlaku untuk kedua tipe.
--
-- Dampak: setelah ini Pengaturan Web bisa disimpan dan pengaturannya mulai berlaku, termasuk
-- untuk can_manage_dad(). Beri tahu admin sebelum menjalankan.
-- Lock: ACCESS EXCLUSIVE sesaat pada tabel satu baris.
-- Aman dijalankan berulang: tidak melakukan apa pun bila kolom sudah jsonb.
-- Bergantung pada 20261228000100 (can_manage_dad versi to_jsonb).
--
-- Rollback (destruktif untuk baris non-boolean seperti web_settings):
--   begin;
--   delete from public.site_settings where jsonb_typeof(value) <> 'boolean';
--   alter table public.site_settings alter column value type boolean using (value #>> '{}')::boolean;
--   commit;
-- =============================================================================

begin;

do $$
begin
    if (select data_type from information_schema.columns
        where table_schema = 'public' and table_name = 'site_settings' and column_name = 'value') = 'boolean' then
        alter table public.site_settings alter column value type jsonb using to_jsonb(value);
    end if;
end
$$;

commit;
