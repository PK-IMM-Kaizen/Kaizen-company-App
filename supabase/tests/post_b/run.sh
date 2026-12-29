#!/usr/bin/env bash
# Validasi migrasi 0200 (handle_new_user), 0300 (policy template), 0400 (grant), dan 0500
# (site_settings jsonb) di Postgres lokal sekali pakai. Tidak pernah menyentuh Supabase:
# container --network none, tanpa port, dihapus otomatis (--rm).
#   bash supabase/tests/post_b/run.sh
# Fixture: fixture produksi Migrasi B + bagian produksi lain (05_prod_extras.sql), lalu Migrasi B
# dan 20261228000000, sehingga keadaan awal = produksi sekarang. Exit code bukan nol bila ada FAIL.
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE="$(cd "$(dirname "$0")" && pwd)"
SUPA="$(cd "$HERE/../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then HERE_M="$(cygpath -m "$HERE")"; SUPA_M="$(cygpath -m "$SUPA")"; else HERE_M="$HERE"; SUPA_M="$SUPA"; fi
NAME="kaizen-postb-test-$$"
docker run -d --rm --name "$NAME" --network none -e POSTGRES_PASSWORD=local-test-only \
  -v "$HERE_M:/h:ro" -v "$SUPA_M/tests/migration_b:/mb:ro" -v "$SUPA_M/migrations:/m:ro" -v "$SUPA_M/rollback:/rb:ro" \
  postgres:17-alpine >/dev/null
trap 'docker stop "$NAME" >/dev/null 2>&1 || true' EXIT
until docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done
sleep 1

q() { local db="$1"; shift; docker exec -i "$NAME" psql -U postgres -d "$db" -X -q -v ON_ERROR_STOP=1 "$@"; }
# Seperti Supabase Auth: insert auth.users dengan session_user = supabase_auth_admin.
signup() { docker exec -i "$NAME" psql -U supabase_auth_admin -d "$1" -X -q -v ON_ERROR_STOP=1 \
  -c "insert into auth.users (id, email) values ('$2', '$2@test.local')"; }
NEW="20261228000200_harden_handle_new_user 20261228000300_drop_template_storage_policy 20261228000400_revoke_excess_table_grants 20261228000500_site_settings_jsonb"

prod_state() {
  docker exec "$NAME" createdb -U postgres "$1"
  q "$1" -v value_type=boolean -f /mb/00_fixture_prod.sql
  q "$1" -f /mb/10_helpers.sql
  q "$1" -f /h/05_prod_extras.sql
  q "$1" -f /m/20261228000000_profile_role_guard.sql
  q "$1" -f /m/20261228000100_dad_server_registration.sql
}

echo "===== Uji: keadaan produksi -> 0200..0500 (dua kali) ====="
prod_state pb
signup pb 00000000-0000-0000-0000-0000000000b0
q pb -f /h/15_before.sql
for run in 1 2; do for m in $NEW; do echo "-> $m (run $run)"; q pb -f "/m/$m.sql"; done; done
signup pb 00000000-0000-0000-0000-0000000000b1
signup pb 00000000-0000-0000-0000-0000000000b2
q pb -f /h/20_after.sql
echo "-> uji can_manage_dad varian jsonb dari Migrasi B (30_tests_jsonb.sql)"
q pb -f /mb/30_tests_jsonb.sql
MAIN="$(q pb -At -F ' | ' -c 'select * from t.report()')"; echo "$MAIN"

echo; echo "===== Rollback: 0500..0200 dibalik, keadaan harus sama dengan sebelum migrasi ====="
prod_state pre
PRE="$(q pre -f /h/95_snapshot.sql)"
prod_state rb
for m in $NEW; do q rb -f "/m/$m.sql"; done
q rb -c "insert into public.site_settings (key, value) values ('web_settings', '{\"adminPages\":{}}')"
for m in $(echo $NEW | tr ' ' '\n' | sort -r); do echo "-> rollback ${m%%_*}"; q rb -f "/rb/${m%%_*}_down.sql"; done
signup rb 00000000-0000-0000-0000-0000000000b3
RBBAK="$(q rb -At -c "select key || '=' || value::text || '|anon:' || has_table_privilege('anon', 'private.site_settings_rollback_backup', 'select') from private.site_settings_rollback_backup")"
RBROLE="$(q rb -At -c "select coalesce(role, '<null>') from public.profiles where id = '00000000-0000-0000-0000-0000000000b3'")"
POST="$(q rb -f /h/95_snapshot.sql)"
DIFF="$(diff <(echo "$PRE") <(echo "$POST") || true)"
echo "${DIFF:-<tidak ada perbedaan>}"
if [ -z "$DIFF" ]; then RB1="PASS | rollback: keadaan identik dengan produksi sebelum 0200-0500"; else RB1="FAIL | rollback: keadaan berbeda (lihat diff)"; fi
if [ "$RBROLE" = "<null>" ]; then RB2="PASS | rollback 0200: sign-up tetap role null (guard)"; else RB2="FAIL | rollback 0200: role sign-up = $RBROLE"; fi
if [ "$RBBAK" = 'web_settings={"adminPages": {}}|anon:false' ]; then RB3="PASS | rollback 0500: web_settings dibackup ke private, tidak terbaca anon"; else RB3="FAIL | rollback 0500: backup = $RBBAK"; fi
echo "$RB1"; echo "$RB2"; echo "$RB3"

ALL="$MAIN"$'\n'"$RB1"$'\n'"$RB2"$'\n'"$RB3"
echo; echo "TOTAL: $(grep -c '^PASS' <<<"$ALL") pass / $(grep -c '^FAIL' <<<"$ALL") fail"
! grep -q '^FAIL' <<<"$ALL"
