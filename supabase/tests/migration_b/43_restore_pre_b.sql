-- Blok verifikasi Migrasi B (dipakai run.sh). Dulu disalin dari rencana remediasi; kini disimpan di sini.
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
