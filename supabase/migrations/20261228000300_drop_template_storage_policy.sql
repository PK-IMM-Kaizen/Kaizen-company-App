-- =============================================================================
-- S7 (audit SUPABASE_SECURITY_AUDIT.md): hapus policy Storage sisa template
-- =============================================================================
-- DRAFT — belum disetujui. Jalankan manual di SQL Editor hanya setelah disetujui.
--
-- Produksi punya policy INSERT "Allow public upload payment proof" di storage.objects untuk
-- role public dengan with check (bucket_id = 'nama_bucket_kamu'). Bucket itu tidak ada, jadi
-- policy ini tidak berpengaruh sekarang; bila suatu saat dibuat bucket dengan nama itu, siapa
-- pun bisa mengunggah ke sana. Tidak dipakai kode aplikasi (grep: tidak ada 'nama_bucket_kamu').
--
-- Dampak aplikasi: tidak ada. Aman dijalankan berulang. Tidak menyentuh file.
-- Tidak bergantung pada migrasi lain; boleh dijalankan sebelum atau sesudah 20261228000100.
-- =============================================================================

drop policy if exists "Allow public upload payment proof" on storage.objects;
