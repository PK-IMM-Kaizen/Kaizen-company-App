-- Rollback 20261230000100_audit_log_protection: kembali ke policy dan grant sebelum Fase 2.
-- Data system_logs tidak disentuh. Setelah ini log kembali bisa diubah/dihapus service_role.
begin;

drop trigger if exists system_logs_append_only on public.system_logs;
drop trigger if exists system_logs_no_truncate on public.system_logs;
drop function if exists private.purge_expired_system_logs();
drop function if exists private.system_logs_append_only();
drop function if exists private.system_logs_no_truncate();

drop policy if exists "system_logs: superadmin read" on public.system_logs;
drop policy if exists "system_logs: admin read content" on public.system_logs;
drop policy if exists "system_logs: admin read" on public.system_logs;
create policy "system_logs: admin read" on public.system_logs for select to authenticated
    using ((select private.is_admin()));

drop policy if exists "system_logs: admin append" on public.system_logs;
create policy "system_logs: admin append" on public.system_logs for insert to authenticated
    with check ((select private.is_admin()));
drop function if exists private.is_server_audit_log(text, text);

grant truncate on public.system_logs to service_role;

commit;
