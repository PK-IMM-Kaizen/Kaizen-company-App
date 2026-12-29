#!/usr/bin/env bash
# Validasi migrasi 20261229000100_db_hardening (O6, O7, O8) di Postgres lokal sekali pakai.
# Tidak pernah menyentuh Supabase: container --network none, tanpa port, dihapus otomatis (--rm).
#   bash supabase/tests/db_hardening/run.sh
# Exit code bukan nol bila ada FAIL.
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE="$(cd "$(dirname "$0")" && pwd)"
SUPA="$(cd "$HERE/../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then SUPA_M="$(cygpath -m "$SUPA")"; else SUPA_M="$SUPA"; fi
NAME="kaizen-dbhard-test-$$"
docker run -d --rm --name "$NAME" --network none -e POSTGRES_PASSWORD=local-test-only \
  -v "$SUPA_M/tests:/t:ro" -v "$SUPA_M/migrations:/m:ro" -v "$SUPA_M/rollback:/rb:ro" \
  postgres:17-alpine >/dev/null
trap 'docker stop "$NAME" >/dev/null 2>&1 || true' EXIT
until docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done
sleep 1

M=20261229000100_db_hardening
ADMIN=00000000-0000-0000-0000-00000000a001
NONAME=00000000-0000-0000-0000-00000000a002
R=""
chk() { if [ "$2" = "$3" ]; then R+="PASS | $1"$'\n'; else R+="FAIL | $1 (harap: $3, dapat: $2)"$'\n'; fi; }

setup() { # $1 = nama database
  docker exec "$NAME" createdb -U postgres "$1"
  local q="docker exec -i $NAME psql -U postgres -d $1 -X -q -v ON_ERROR_STOP=1"
  $q -v value_type=boolean -f /t/migration_b/00_fixture_prod.sql
  $q -f /t/migration_b/10_helpers.sql
  $q -f /t/post_b/05_prod_extras.sql
  # Seperti produksi: default EXECUTE fungsi milik postgres di public untuk anon/authenticated/service_role,
  # dan tabel system_logs dengan policy admin append.
  $q -c "alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role"
  $q -c "create table public.system_logs (id uuid primary key default gen_random_uuid(), admin_name text, user_email text, action text, target text, type text, module text, details text, created_at timestamptz default now())"
  $q -c "alter table public.system_logs enable row level security"
  $q -c "create policy uji_admin_append on public.system_logs for insert to authenticated with check ((select private.is_admin()))"
  $q -c "create policy uji_admin_read on public.system_logs for select to authenticated using ((select private.is_admin()))"
  $q -c "insert into auth.users (id, email) values ('$ADMIN', 'admin@test.local'), ('$NONAME', 'tanpa-nama@test.local') on conflict do nothing"
  $q -c "insert into public.profiles (id, email, full_name, role) values ('$ADMIN', 'admin@test.local', 'Admin Uji', 'admin'), ('$NONAME', 'tanpa-nama@test.local', '  ', 'admin') on conflict (id) do update set full_name = excluded.full_name, role = 'admin'"
}
snapshot() { docker exec -i "$NAME" psql -U postgres -d "$1" -X -q -At -c "
  select 'acl|' || pg_get_userbyid(defaclrole) || '|' || defaclobjtype::text || '|' || coalesce(n.nspname, '*') || '|' || array_to_string(defaclacl, ',')
    from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
  union all select 'bucket|' || id || '|' || coalesce(file_size_limit::text, 'null') || '|' || coalesce(array_to_string(allowed_mime_types, ','), 'null') from storage.buckets
  union all select 'trigger|' || tgname from pg_trigger where tgrelid = 'public.system_logs'::regclass and not tgisinternal
  order by 1"; }

setup pre
PRE="$(snapshot pre)"
qa() { docker exec -i "$NAME" psql -U postgres -d hd -X -q -At "$@"; }
setup hd
# Kontrol: sebelum migrasi, fungsi baru di public bisa dieksekusi anon.
qa -c "create function public.uji_sebelum() returns int language sql as 'select 1'"
chk "kontrol: sebelum migrasi fungsi baru bisa dieksekusi anon" "$(qa -c "select has_function_privilege('anon', 'public.uji_sebelum()', 'execute')")" "t"

echo "-> $M (dua kali, idempoten)"
qa -v ON_ERROR_STOP=1 -f "/m/$M.sql"; qa -v ON_ERROR_STOP=1 -f "/m/$M.sql"

# O6
ins() { qa -c "select t.as_role('$1', $2, \$\$insert into public.system_logs (admin_name, user_email, action) values ('Super Admin', 'palsu@contoh.test', 'uji') returning admin_name || '|' || coalesce(user_email, '<null>')\$\$)"; }
chk "O6: admin_name dan user_email dari sesi, bukan dari browser" "$(ins authenticated "'$ADMIN'")" "Admin Uji|admin@test.local"
chk "O6: tanpa full_name, admin_name = email akun" "$(ins authenticated "'$NONAME'")" "tanpa-nama@test.local|tanpa-nama@test.local"
chk "O6: service role (tanpa sesi) tetap memakai nilai dari server" "$(ins service_role null)" "Super Admin|palsu@contoh.test"
chk "O6: anon tetap tidak bisa menulis log" "$(ins anon null)" "ERR:42501"
chk "O6: pengguna tidak bisa memanggil fungsi trigger" "$(qa -c "select has_function_privilege('authenticated', 'private.system_logs_set_actor()', 'execute')")" "f"

# O7
qa -c "create function public.uji_sesudah() returns int language sql as 'select 1'"
qa -c "create function private.uji_sesudah() returns int language sql as 'select 1'"
chk "O7: fungsi baru di public tidak bisa dieksekusi anon" "$(qa -c "select has_function_privilege('anon', 'public.uji_sesudah()', 'execute')")" "f"
chk "O7: fungsi baru di public tidak bisa dieksekusi authenticated" "$(qa -c "select has_function_privilege('authenticated', 'public.uji_sesudah()', 'execute')")" "f"
chk "O7: fungsi baru di public tetap bisa dieksekusi service_role" "$(qa -c "select has_function_privilege('service_role', 'public.uji_sesudah()', 'execute')")" "t"
chk "O7: fungsi baru di private tidak bisa dieksekusi anon" "$(qa -c "select has_function_privilege('anon', 'private.uji_sesudah()', 'execute')")" "f"
chk "O7: fungsi lama tidak berubah (uji_sebelum tetap bisa anon)" "$(qa -c "select has_function_privilege('anon', 'public.uji_sebelum()', 'execute')")" "t"
chk "O7: grant eksplisit lama tetap (private.is_admin untuk anon)" "$(qa -c "select has_function_privilege('anon', 'private.is_admin()', 'execute')")" "t"

# O8
chk "O8: 4 bucket konten 10 MB + MIME gambar" "$(qa -c "select count(*) from storage.buckets where id in ('ekowir_images','news_images','organization-assets','pengurus_photos') and file_size_limit = 10485760 and allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/avif']")" "4"
chk "O8: bucket DAD tidak berubah" "$(qa -c "select string_agg(id || ':' || file_size_limit, ',' order by id) from storage.buckets where id like 'dad_%'")" "dad_payments:5242880,dad_photos:10485760"
chk "O8: SVG tidak diizinkan" "$(qa -c "select count(*) from storage.buckets where 'image/svg+xml' = any(allowed_mime_types)")" "0"

# Rollback
qa -v ON_ERROR_STOP=1 -c "drop function public.uji_sebelum(), public.uji_sesudah(), private.uji_sesudah()"
qa -v ON_ERROR_STOP=1 -f /rb/20261229000100_down.sql
POST="$(docker exec -i "$NAME" psql -U postgres -d hd -X -q -At -c "select 1" >/dev/null; snapshot hd)"
DIFF="$(diff <(echo "$PRE") <(echo "$POST") || true)"
[ -n "$DIFF" ] && echo "$DIFF"
chk "rollback: default ACL, bucket, dan trigger identik dengan sebelum migrasi" "${DIFF:-<sama>}" "<sama>"

printf '%s' "$R"
echo "TOTAL: $(grep -c '^PASS' <<<"$R") pass / $(grep -c '^FAIL' <<<"$R") fail"
! grep -q '^FAIL' <<<"$R"
