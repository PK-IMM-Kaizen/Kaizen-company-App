-- =============================================================================
-- Agenda "selesai" disimpan di database (sebelumnya hanya di localStorage browser admin,
-- sehingga pengunjung dan admin lain tetap melihat agenda sebagai aktif).
-- Aman dijalankan berulang. Tidak mengubah data yang sudah ada (semua agenda = belum selesai).
-- Hak akses ikut policy agendas yang ada: publik hanya baca, admin boleh update.
-- =============================================================================

begin;

alter table public.agendas
    add column if not exists is_completed boolean not null default false;

comment on column public.agendas.is_completed is
    'true = agenda sudah selesai; disembunyikan dari beranda publik, tetap terlihat di dashboard.';

commit;
