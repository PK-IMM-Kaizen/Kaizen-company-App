-- Rollback 20261228000300_drop_template_storage_policy.sql. Tidak disarankan: policy ini tidak
-- dipakai, dan membuat ulang berarti membuka unggahan publik bila bucket 'nama_bucket_kamu' dibuat.
create policy "Allow public upload payment proof" on storage.objects for insert to public
    with check (bucket_id = 'nama_bucket_kamu');
