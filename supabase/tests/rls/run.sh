#!/usr/bin/env bash
# Runs the RLS test suite in a throwaway local Postgres container. Never touches Supabase.
#   bash supabase/tests/rls/run.sh
# Prints the access matrix twice: against the SIMULATED insecure baseline, then after the
# migration. Exit code is non-zero if any post-migration test fails.
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then HERE_M="$(cygpath -m "$HERE")"; ROOT_M="$(cygpath -m "$ROOT")"; else HERE_M="$HERE"; ROOT_M="$ROOT"; fi
NAME="kaizen-rls-test-$$"

docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test \
  -v "$HERE_M:/tests:ro" -v "$ROOT_M/supabase/migrations:/migrations:ro" postgres:17-alpine >/dev/null
trap 'docker stop "$NAME" >/dev/null 2>&1 || true' EXIT
until docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done
sleep 1

psql() { docker exec -i "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql -f /tests/00_stub_supabase.sql
psql -f /tests/10_seed.sql

echo "===== BEFORE migration (simulated insecure baseline) ====="
BEFORE="$(psql -f /tests/20_access_matrix.sql)"
echo "$BEFORE"

echo
echo "===== Applying migration ====="
for f in $(docker exec "$NAME" sh -c 'ls /migrations/*.sql' | sort); do echo "-> $f"; psql -f "$f"; done
echo "-> re-applying (idempotency check)"
for f in $(docker exec "$NAME" sh -c 'ls /migrations/*.sql' | sort); do psql -f "$f"; done

echo
echo "===== AFTER migration ====="
AFTER="$(psql -f /tests/20_access_matrix.sql)"
echo "$AFTER"

echo
echo "BEFORE: $(grep -c '^PASS' <<<"$BEFORE") pass / $(grep -c '^FAIL' <<<"$BEFORE") fail"
echo "AFTER:  $(grep -c '^PASS' <<<"$AFTER") pass / $(grep -c '^FAIL' <<<"$AFTER") fail"
! grep -q '^FAIL' <<<"$AFTER"
