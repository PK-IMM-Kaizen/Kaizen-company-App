-- Audit logging Fase 2: proteksi public.system_logs.
--   1. Insert dari browser (authenticated) tidak boleh memakai modul atau aksi milik server
--      (audit akun dan log login). Log server ditulis service role dan melewati RLS.
--   2. Append-only: UPDATE, DELETE, dan TRUNCATE ditolak trigger untuk semua role, termasuk
--      service_role; TRUNCATE juga dicabut. Satu-satunya jalan hapus: retensi 12 bulan lewat
--      private.purge_expired_system_logs(), hanya bisa dipanggil pemilik (SQL Editor).
--   3. Baca: superadmin semua; admin semua kecuali modul 'Pengguna & Akses' dan 'Autentikasi'.
-- Tidak mengubah data atau kolom. Idempoten. Rollback: supabase/rollback/20261230000100_down.sql

begin;

-- 1 + 3. Policy ----------------------------------------------------------------------------

-- Daftar dibandingkan setelah lower/trim agar variasi spasi atau huruf tidak lolos.
create or replace function private.is_server_audit_log(p_module text, p_action text)
returns boolean language sql immutable set search_path = '' as $$
    select lower(btrim(coalesce(p_module, ''))) in ('pengguna & akses', 'autentikasi')
        or lower(btrim(coalesce(p_action, ''))) in (
            'akun dibuat', 'role diubah', 'kata sandi diganti', 'akun dinonaktifkan',
            'akun diaktifkan', 'akun dihapus', 'login berhasil', 'login gagal', 'login diblokir'
        )
$$;
revoke all on function private.is_server_audit_log(text, text) from public;
grant execute on function private.is_server_audit_log(text, text) to authenticated;

drop policy if exists "system_logs: admin append" on public.system_logs;
create policy "system_logs: admin append" on public.system_logs for insert to authenticated
    with check ((select private.is_admin()) and not private.is_server_audit_log(module, action));

drop policy if exists "system_logs: admin read" on public.system_logs;
drop policy if exists "system_logs: superadmin read" on public.system_logs;
create policy "system_logs: superadmin read" on public.system_logs for select to authenticated
    using ((select private.is_superadmin()));
drop policy if exists "system_logs: admin read content" on public.system_logs;
create policy "system_logs: admin read content" on public.system_logs for select to authenticated
    using ((select private.is_admin()) and lower(btrim(coalesce(module, ''))) not in ('pengguna & akses', 'autentikasi'));

-- 2. Append-only -------------------------------------------------------------------------

create or replace function private.system_logs_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
    -- Hanya penghapusan retensi: GUC lokal-transaksi diset oleh purge_expired_system_logs(),
    -- dan baris harus benar-benar sudah lewat 12 bulan.
    if tg_op = 'DELETE'
       and current_setting('kaizen.audit_retention_purge', true) = 'on'
       and old.created_at < now() - interval '12 months' then
        return old;
    end if;
    raise exception 'system_logs bersifat append-only: % ditolak', tg_op using errcode = '42501';
end
$$;

create or replace function private.system_logs_no_truncate()
returns trigger language plpgsql set search_path = '' as $$
begin
    raise exception 'system_logs bersifat append-only: TRUNCATE ditolak' using errcode = '42501';
end
$$;
revoke all on function private.system_logs_append_only(), private.system_logs_no_truncate() from public, anon, authenticated, service_role;

drop trigger if exists system_logs_append_only on public.system_logs;
create trigger system_logs_append_only
    before update or delete on public.system_logs
    for each row execute function private.system_logs_append_only();

drop trigger if exists system_logs_no_truncate on public.system_logs;
create trigger system_logs_no_truncate
    before truncate on public.system_logs
    for each statement execute function private.system_logs_no_truncate();

revoke truncate on public.system_logs from anon, authenticated, service_role;

-- Retensi 12 bulan. Jalankan hanya setelah ekspor bulanan tersedia (lihat prosedur retensi).
create or replace function private.purge_expired_system_logs()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
    n bigint;
begin
    perform set_config('kaizen.audit_retention_purge', 'on', true);
    delete from public.system_logs where created_at < now() - interval '12 months';
    get diagnostics n = row_count;
    perform set_config('kaizen.audit_retention_purge', 'off', true);
    return n;
end
$$;
revoke all on function private.purge_expired_system_logs() from public, anon, authenticated, service_role;

commit;
