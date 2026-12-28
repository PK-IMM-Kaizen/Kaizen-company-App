-- =============================================================================
-- Pendaftaran DAD lewat server + data DAD tertutup bagi admin yang dibatasi
-- =============================================================================
-- URUTAN WAJIB: deploy dulu kode yang berisi /api/dad/register, BARU jalankan migrasi ini.
-- Kalau migrasi jalan lebih dulu, form lama (insert langsung dari browser) akan gagal.
--
-- Isi:
--   * Mencabut izin anon untuk INSERT dad_registrations dan upload ke bucket DAD.
--     Pendaftaran sekarang hanya lewat /api/dad/register (service role, cek is_dad_open,
--     rate limit, validasi file). Ini juga menutup celah "pendaftaran tetap masuk saat ditutup".
--   * Unique index pada bukti_pembayaran_path: satu tiket pendaftaran tidak bisa dipakai dua kali.
--   * Bucket dad_photos menjadi private (foto wajah = data pribadi); admin memakai signed URL.
--   * private.can_manage_dad(): superadmin, atau admin selama halaman "Pendaftar DAD" tidak
--     dimatikan di Pengaturan Web → Akses Role Admin. Dipakai oleh policy dad_registrations,
--     storage DAD, dan toggle is_dad_open. Sebelumnya pembatasan itu hanya menyembunyikan menu.
--
-- Aman dijalankan berulang. Tidak mengubah atau menghapus baris data.
-- Bisa gagal di unique index bila sudah ada dua baris dengan bukti_pembayaran_path sama;
-- seluruh migrasi lalu dibatalkan (satu transaksi). Cek dulu:
--   select bukti_pembayaran_path, count(*) from public.dad_registrations
--   where bukti_pembayaran_path is not null group by 1 having count(*) > 1;
-- Bergantung pada 20261210000000_security_hardening.sql.
-- =============================================================================

begin;

create or replace function private.can_manage_dad()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select (select private.is_superadmin())
        or (
            (select private.is_admin())
            -- Tipe kolom site_settings.value tidak boleh diasumsikan (error produksi 42883: boolean;
            -- stub test lokal: jsonb).
            -- to_jsonb() menerima tipe apa pun; adminPages hanya dibaca bila nilainya objek JSON,
            -- sama seperti mergeWebSettings() di aplikasi (selain objek = pengaturan default).
            and coalesce(
                (select case when jsonb_typeof(to_jsonb(s.value)) = 'object'
                             then to_jsonb(s.value) -> 'adminPages' ->> '/dashboard/daftar-dad'
                        end
                 from public.site_settings s where s.key = 'web_settings'),
                'true'
            ) <> 'false'
        )
$$;

revoke all on function private.can_manage_dad() from public;
grant execute on function private.can_manage_dad() to anon, authenticated;

create unique index if not exists dad_registrations_bukti_path_key
    on public.dad_registrations (bukti_pembayaran_path)
    where bukti_pembayaran_path is not null;

-- dad_registrations: tidak ada lagi insert dari browser.
drop policy if exists "dad_registrations: public register" on public.dad_registrations;
drop policy if exists "dad_registrations: admin read" on public.dad_registrations;
drop policy if exists "dad_registrations: admin update" on public.dad_registrations;
drop policy if exists "dad_registrations: admin delete" on public.dad_registrations;

create policy "dad_registrations: admin read" on public.dad_registrations for select to authenticated
    using ((select private.can_manage_dad()));
create policy "dad_registrations: admin update" on public.dad_registrations for update to authenticated
    using ((select private.can_manage_dad())) with check ((select private.can_manage_dad()));
create policy "dad_registrations: admin delete" on public.dad_registrations for delete to authenticated
    using ((select private.can_manage_dad()));

revoke insert on public.dad_registrations from anon, authenticated;

-- site_settings: admin hanya boleh membuka/menutup DAD bila halaman DAD diizinkan untuknya.
drop policy if exists "site_settings: insert" on public.site_settings;
drop policy if exists "site_settings: update" on public.site_settings;
create policy "site_settings: insert" on public.site_settings for insert to authenticated
    with check ((select private.is_superadmin()) or (key = 'is_dad_open' and (select private.can_manage_dad())));
create policy "site_settings: update" on public.site_settings for update to authenticated
    using ((select private.is_superadmin()) or (key = 'is_dad_open' and (select private.can_manage_dad())))
    with check ((select private.is_superadmin()) or (key = 'is_dad_open' and (select private.can_manage_dad())));

-- Storage
update storage.buckets set public = false where id = 'dad_photos';

drop policy if exists "dad buckets: public upload" on storage.objects;
drop policy if exists "app buckets: admin read" on storage.objects;
drop policy if exists "app buckets: admin upload" on storage.objects;
drop policy if exists "app buckets: admin update" on storage.objects;
drop policy if exists "app buckets: admin delete" on storage.objects;
drop policy if exists "dad buckets: admin read" on storage.objects;
drop policy if exists "dad buckets: admin delete" on storage.objects;

-- Bucket konten publik (bukan data pribadi): admin mengelola penuh.
create policy "app buckets: admin read" on storage.objects for select to authenticated
    using (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets', 'news_images')
        and (select private.is_admin())
    );
create policy "app buckets: admin upload" on storage.objects for insert to authenticated
    with check (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets', 'news_images')
        and (select private.is_admin())
    );
create policy "app buckets: admin update" on storage.objects for update to authenticated
    using (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets', 'news_images')
        and (select private.is_admin())
    )
    with check (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets', 'news_images')
        and (select private.is_admin())
    );
create policy "app buckets: admin delete" on storage.objects for delete to authenticated
    using (
        bucket_id in ('alumni_photos', 'pengurus_photos', 'ekowir_images', 'organization-assets', 'news_images')
        and (select private.is_admin())
    );

-- Bucket DAD (data pribadi): hanya baca (untuk signed URL) dan hapus. Upload hanya lewat
-- signed upload URL dari /api/dad/register, yang tidak memerlukan policy.
create policy "dad buckets: admin read" on storage.objects for select to authenticated
    using (bucket_id in ('dad_photos', 'dad_payments') and (select private.can_manage_dad()));
create policy "dad buckets: admin delete" on storage.objects for delete to authenticated
    using (bucket_id in ('dad_photos', 'dad_payments') and (select private.can_manage_dad()));

commit;
