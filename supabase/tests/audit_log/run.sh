#!/usr/bin/env bash
# Uji migrasi 20261230000100_audit_log_protection (audit logging Fase 2) di Postgres lokal sekali pakai.
# Tidak pernah menyentuh Supabase: container --network none, tanpa port, dihapus otomatis (--rm).
#   bash supabase/tests/audit_log/run.sh
# Exit code bukan nol bila ada FAIL.
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE="$(cd "$(dirname "$0")" && pwd)"
SUPA="$(cd "$HERE/../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then SUPA_M="$(cygpath -m "$SUPA")"; else SUPA_M="$SUPA"; fi

if [ -n "${LOCAL_PG_BIN:-}" ]; then
  # Mode tanpa Docker: cluster Postgres sekali pakai di direktori sementara, hanya localhost,
  # port acak, dihapus setelah selesai. Tidak menyentuh instance Postgres lain di mesin.
  #   LOCAL_PG_BIN="/c/Program Files/PostgreSQL/18/bin" bash supabase/tests/audit_log/run.sh
  WORK="$(mktemp -d "${TMPDIR:-/tmp}/kaizen-auditlog-XXXXXX")"
  PORT=$(( 54000 + RANDOM % 900 ))
  "$LOCAL_PG_BIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 --no-locale >/dev/null
  "$LOCAL_PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -c listen_addresses=localhost" -l "$WORK/pg.log" -w start >/dev/null
  trap '"$LOCAL_PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
  T="$SUPA_M/tests"; MIG="$SUPA_M/migrations"; RB="$SUPA_M/rollback"
  "$LOCAL_PG_BIN/createdb" -h localhost -p "$PORT" -U postgres al
  qa() { "$LOCAL_PG_BIN/psql" -h localhost -p "$PORT" -U postgres -d al -X -q -At "$@"; }
else
  NAME="kaizen-auditlog-test-$$"
  docker run -d --rm --name "$NAME" --network none -e POSTGRES_PASSWORD=local-test-only \
    -v "$SUPA_M/tests:/t:ro" -v "$SUPA_M/migrations:/m:ro" -v "$SUPA_M/rollback:/rb:ro" \
    postgres:17-alpine >/dev/null
  trap 'docker stop "$NAME" >/dev/null 2>&1 || true' EXIT
  until docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done
  sleep 1
  T=/t; MIG=/m; RB=/rb
  docker exec "$NAME" createdb -U postgres al
  qa() { docker exec -i "$NAME" psql -U postgres -d al -X -q -At "$@"; }
fi

M=20261230000100_audit_log_protection
SUPER=00000000-0000-0000-0000-00000000c001
ADMIN=00000000-0000-0000-0000-00000000c002
USER=00000000-0000-0000-0000-00000000c003
R=""
chk() { if [ "$2" = "$3" ]; then R+="PASS | $1"$'\n'; else R+="FAIL | $1 (harap: $3, dapat: $2)"$'\n'; fi; }

qa -v ON_ERROR_STOP=1 -v value_type=boolean -f "$T/migration_b/00_fixture_prod.sql"
qa -v ON_ERROR_STOP=1 -f "$T/migration_b/10_helpers.sql"
qa -v ON_ERROR_STOP=1 -f "$T/post_b/05_prod_extras.sql"
# system_logs persis seperti produksi: kolom, RLS, policy, grant, dan trigger set_actor.
qa -v ON_ERROR_STOP=1 <<SQL
create table public.system_logs (id uuid primary key default gen_random_uuid(), admin_name text, action text not null,
  target text, type text, created_at timestamptz default timezone('utc', now()), user_email text, module text, details text);
alter table public.system_logs enable row level security;
create policy "system_logs: admin read" on public.system_logs for select to authenticated using ((select private.is_admin()));
create policy "system_logs: admin append" on public.system_logs for insert to authenticated with check ((select private.is_admin()));
revoke all on public.system_logs from anon, authenticated;
grant select, insert on public.system_logs to anon, authenticated;
grant all on public.system_logs to service_role;
insert into auth.users (id, email) values ('$SUPER','super@test.local'), ('$ADMIN','admin@test.local'), ('$USER','user@test.local') on conflict do nothing;
insert into public.profiles (id, email, full_name, role) values ('$SUPER','super@test.local','Super Uji','superadmin'),
  ('$ADMIN','admin@test.local','Admin Uji','admin'), ('$USER','user@test.local','User Uji','user')
  on conflict (id) do update set role = excluded.role, full_name = excluded.full_name;
SQL
# Prasyarat migrasi db_hardening (seperti di supabase/tests/db_hardening/run.sh).
qa -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then create role supabase_storage_admin nologin; end if; end \$\$"
qa -c "grant usage, create on schema storage to supabase_storage_admin"
qa -v ON_ERROR_STOP=1 -f "$MIG/20261229000100_db_hardening.sql" >/dev/null

# Data contoh seperti produksi (ditulis superuser, setara server/service role).
qa -v ON_ERROR_STOP=1 <<'SQL'
insert into public.system_logs (admin_name, user_email, action, target, type, module, details, created_at) values
 ('a@x','a@x','Login Berhasil','Dashboard Panel','users','Autentikasi','x', now() - interval '13 months'),
 ('a@x','a@x','Akun Dihapus','u@x','users','Pengguna & Akses','{}', now() - interval '2 days'),
 ('a@x','a@x','memperbarui berita','Judul','news',null,null, now() - interval '13 months'),
 ('a@x','a@x','menghapus','Peserta DAD','users',null,null, now() - interval '1 day'),
 ('a@x','a@x','membuka','Pendaftaran','settings',null,null, now());
SQL
BEFORE_ROWS="$(qa -c "select count(*) || ':' || md5(string_agg(id::text || action || coalesce(module,'') || created_at::text, ',' order by id)) from public.system_logs")"

as() { qa -c "select t.as_role('$1', $2, \$q\$$3\$q\$)"; }
sel() { as authenticated "'$1'" "select string_agg(action, ',' order by action) from public.system_logs"; }
insa() { as authenticated "'$1'" "insert into public.system_logs (action, target, type, module) values ($2) returning action"; }

# Kontrol sebelum migrasi: celah yang ditutup memang ada.
chk "kontrol: sebelum migrasi admin bisa menulis log Akun Dihapus palsu" "$(insa $ADMIN "'Akun Dihapus','x','users','Pengguna & Akses'")" "Akun Dihapus"
chk "kontrol: sebelum migrasi admin membaca log login" "$(sel $ADMIN)" "Akun Dihapus,Login Berhasil,membuka,memperbarui berita,menghapus"
chk "kontrol: sebelum migrasi service role bisa menghapus log" "$(as service_role null "with d as (delete from public.system_logs returning 1) select count(*) from d")" "5"

echo "-> $M (dua kali, idempoten)"
qa -v ON_ERROR_STOP=1 -f "$MIG/$M.sql"; qa -v ON_ERROR_STOP=1 -f "$MIG/$M.sql"
chk "migrasi tidak mengubah data" "$(qa -c "select count(*) || ':' || md5(string_agg(id::text || action || coalesce(module,'') || created_at::text, ',' order by id)) from public.system_logs")" "$BEFORE_ROWS"

# Insert dari browser
for v in "'Akun Dibuat','x','users',null" "'Role Diubah','x',null,'Pengguna & Akses'" "'Login Berhasil','Dashboard Panel','users','Autentikasi'" \
         "' login gagal ','x','users',null" "'memperbarui','x','news','autentikasi'" "'Kata Sandi Diganti','x','users',null" "'AKUN DIHAPUS','x',null,null"; do
  chk "admin tidak bisa menulis log server palsu: ($v)" "$(insa $ADMIN "$v")" "ERR:42501"
done
chk "superadmin juga tidak bisa menulis log server dari browser" "$(insa $SUPER "'Akun Dihapus','x','users','Pengguna & Akses'")" "ERR:42501"
# Aksi yang benar-benar dipakai enam halaman dashboard (aspirasi, berita, bidang, daftar-dad, organisasi, pengaturan-web).
for a in "'menghapus','Aspirasi dari X','aspirasi'" "'memperbarui status & catatan pada','Aspirasi','aspirasi'" \
         "'menerbitkan berita','Judul','news'" "'memperbarui berita','Judul','news'" "'menghapus berita','Judul','news'" \
         "'memperbarui','Deskripsi/Foto Bidang: X','bidang'" "'menghapus','Peserta DAD: X','users'" "'mengubah status','Peserta DAD (X)','users'" \
         "'memperbarui','Profil & Identitas Organisasi','organisasi'" "'memperbarui','Pengaturan Web & Akses Halaman','settings'" \
         "'membuka','Pendaftaran DAD','settings'" "'menutup','Pendaftaran DAD','settings'"; do
  chk "admin tetap bisa mencatat aktivitas konten: ($a)" "$(as authenticated "'$ADMIN'" "insert into public.system_logs (action, target, type) values ($a) returning action")" "$(cut -d"'" -f2 <<<"$a")"
done
chk "aktor log konten tetap diisi dari sesi" "$(as authenticated "'$ADMIN'" "insert into public.system_logs (admin_name, user_email, action) values ('palsu','palsu@x','menghapus') returning user_email")" "admin@test.local"
chk "user biasa tidak bisa menulis log" "$(insa $USER "'menghapus','x','news',null")" "ERR:42501"
chk "anon tidak bisa menulis log" "$(as anon null "insert into public.system_logs (action) values ('menghapus') returning action")" "ERR:42501"
chk "service role tetap bisa menulis log audit server" "$(as service_role null "insert into public.system_logs (admin_name, user_email, action, target, type, module, details) values ('s@x','s@x','Akun Dihapus','u@x','users','Pengguna & Akses','{}') returning action || '|' || user_email")" "Akun Dihapus|s@x"
chk "service role tetap bisa menulis log login" "$(as service_role null "insert into public.system_logs (action, module) values ('Login Gagal','Autentikasi') returning action")" "Login Gagal"

# Baca
chk "superadmin membaca semua log" "$(sel $SUPER)" "Akun Dihapus,Login Berhasil,membuka,memperbarui berita,menghapus"
chk "admin tidak membaca modul Pengguna & Akses dan Autentikasi" "$(sel $ADMIN)" "membuka,memperbarui berita,menghapus"
chk "user biasa tidak membaca log" "$(sel $USER)" "<null>"
chk "anon tidak membaca log" "$(as anon null "select count(*) from public.system_logs")" "0"
chk "admin tidak bisa menemukan log akun lewat filter" "$(as authenticated "'$ADMIN'" "select count(*) from public.system_logs where module = 'Pengguna & Akses' or action like 'Login%'")" "0"

# Append-only
for r in "authenticated '$SUPER'" "authenticated '$ADMIN'" "service_role null"; do
  set -- $r
  chk "UPDATE ditolak ($1 $2)" "$(as $1 "$2" "with u as (update public.system_logs set details = 'ubah' returning 1) select count(*) from u")" "ERR:42501"
  chk "DELETE ditolak ($1 $2)" "$(as $1 "$2" "with d as (delete from public.system_logs returning 1) select count(*) from d")" "ERR:42501"
  chk "TRUNCATE ditolak ($1 $2)" "$(as $1 "$2" "truncate public.system_logs")" "ERR:42501"
done
chk "TRUNCATE dicabut dari service_role" "$(qa -c "select has_table_privilege('service_role', 'public.system_logs', 'truncate')")" "f"
chk "pemilik (postgres) pun tidak bisa UPDATE tanpa jalur retensi" "$(qa -c "select t.as_role('postgres', null, 'with u as (update public.system_logs set details = null returning 1) select count(*) from u')")" "ERR:42501"
chk "pemilik pun tidak bisa TRUNCATE" "$(qa -c "select t.as_role('postgres', null, 'truncate public.system_logs')")" "ERR:42501"
chk "set GUC retensi tidak membuka UPDATE" "$(as service_role null "select set_config('kaizen.audit_retention_purge','on',true); with u as (update public.system_logs set details = null returning 1) select count(*) from u")" "ERR:42501"
chk "set GUC retensi tidak membuka DELETE baris < 12 bulan" "$(qa -c "select t.as_role('postgres', null, \$\$select set_config('kaizen.audit_retention_purge','on',true); with d as (delete from public.system_logs where created_at > now() - interval '1 month' returning 1) select count(*) from d\$\$)")" "ERR:42501"

# Retensi
chk "fungsi retensi tidak bisa dipanggil service_role/authenticated/anon" "$(qa -c "select string_agg(has_function_privilege(r, 'private.purge_expired_system_logs()', 'execute')::text, ',' order by r) from unnest(array['anon','authenticated','service_role']) r")" "false,false,false"
chk "retensi menghapus tepat baris > 12 bulan" "$(qa -c "select private.purge_expired_system_logs()")" "2"
chk "retensi tidak menyentuh baris < 12 bulan" "$(qa -c "select count(*) from public.system_logs where created_at < now() - interval '12 months'")||$(qa -c "select count(*) from public.system_logs")" "0||3"
chk "setelah retensi, DELETE kembali ditolak dalam sesi yang sama" "$(qa -c "select private.purge_expired_system_logs(); select t.as_role('postgres', null, 'with d as (delete from public.system_logs returning 1) select count(*) from d')" | tail -1)" "ERR:42501"

# Rollback lalu migrasi ulang
qa -v ON_ERROR_STOP=1 -f "$RB/20261230000100_down.sql"
chk "rollback: policy kembali seperti produksi" "$(qa -c "select string_agg(polname || '=' || coalesce(pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)), ';' order by polname) from pg_policy where polrelid = 'public.system_logs'::regclass")" \
  "system_logs: admin append=( SELECT private.is_admin() AS is_admin);system_logs: admin read=( SELECT private.is_admin() AS is_admin)"
chk "rollback: hanya trigger set_actor tersisa" "$(qa -c "select string_agg(tgname, ',') from pg_trigger where tgrelid = 'public.system_logs'::regclass and not tgisinternal")" "system_logs_set_actor"
chk "rollback: TRUNCATE kembali untuk service_role" "$(qa -c "select has_table_privilege('service_role', 'public.system_logs', 'truncate')")" "t"
chk "rollback: data tidak hilang" "$(qa -c "select count(*) from public.system_logs")" "3"
qa -v ON_ERROR_STOP=1 -f "$MIG/$M.sql"
chk "migrasi ulang: admin kembali tidak membaca log akun" "$(sel $ADMIN)" "membuka,menghapus"
chk "migrasi ulang: DELETE service role ditolak" "$(as service_role null "with d as (delete from public.system_logs returning 1) select count(*) from d")" "ERR:42501"

printf '%s' "$R"
echo "TOTAL: $(grep -c '^PASS' <<<"$R") pass / $(grep -c '^FAIL' <<<"$R") fail"
! grep -q '^FAIL' <<<"$R"
