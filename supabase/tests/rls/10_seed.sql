-- LOCAL TEST ONLY: dummy users and rows. No real data.
insert into auth.users (id, email) values
    ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
    ('00000000-0000-0000-0000-00000000000b', 'super@test.local'),
    ('00000000-0000-0000-0000-0000000000c1', 'stranger@test.local'),
    ('00000000-0000-0000-0000-0000000000c2', 'noprofile@test.local'),
    ('00000000-0000-0000-0000-0000000000d1', 'deactivated-admin@test.local')
on conflict do nothing;
insert into public.profiles (id, email, role) values
    ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'admin'),
    ('00000000-0000-0000-0000-00000000000b', 'super@test.local', ' SuperAdmin '),
    ('00000000-0000-0000-0000-0000000000c1', 'stranger@test.local', 'member'),
    ('00000000-0000-0000-0000-0000000000d1', 'deactivated-admin@test.local', 'admin');
-- Admin yang dinonaktifkan lewat PATCH /api/users/status (ban 876000h).
update auth.users set banned_until = now() + interval '100 years' where id = '00000000-0000-0000-0000-0000000000d1';

insert into public.news (title, slug, status) values ('Pub', 'pub', 'published'), ('Draft', 'draft', 'draft');
insert into public.agendas (title) values ('Agenda');
insert into public.pengurus (name, position) values ('Ketua', 'Ketua Umum');
insert into public.divisions (name) values ('Bidang');
insert into public.alumni (name) values ('Alumni');
insert into public.products (name, price) values ('Kaos', 10);
insert into public.aspirations (nama, pesan, status) values ('A', 'Pesan', 'unread');
insert into public.dad_registrations (nama_lengkap, nomor_hp, nim, bukti_pembayaran_path)
    values ('Dummy Peserta', '0800000000', '000', 'proof.jpg');
insert into public.site_settings (key, value) values
    ('is_dad_open', 'true'), ('web_settings', '{}'), ('internal_secret_setting', '"x"');
insert into public.organization_profile (id, name) values (1, 'Org');
insert into public.system_logs (admin_name, action) values ('seed', 'seed');
insert into storage.objects (bucket_id, name) values ('dad_payments', 'proof.jpg'), ('news_images', 'cover.jpg');
