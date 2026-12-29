#!/usr/bin/env bash
# Uji V1 (scripts/dad-rename-objects.mjs) dan S5 (scripts/dad-orphan-delete.mjs) ke Storage API dan PostgREST Supabase sungguhan, lokal.
#   bash supabase/tests/storage_v1/run.sh
# Butuh image lokal public.ecr.aws/supabase/storage-api:v1.112.34 dan postgrest:v16.8.
# Network Docker sendiri; port hanya di 127.0.0.1; semua container dihapus di akhir.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then HERE_M="$(cygpath -m "$HERE")"; else HERE_M="$HERE"; fi
ID=$$; NET="kaizen-v1-test-$ID"; DB="kaizen-v1-db-$ID"; ST="kaizen-v1-storage-$ID"; PR="kaizen-v1-rest-$ID"
SECRET="local-test-only-jwt-secret-at-least-32-chars"
SP=$((20000 + ID % 10000)); RP=$((SP + 1))
cleanup() { docker rm -f "$ST" "$PR" "$DB" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker network create "$NET" >/dev/null
docker run -d --name "$DB" --network "$NET" -e POSTGRES_PASSWORD=local-test-only -v "$HERE_M:/h:ro" postgres:17-alpine >/dev/null
until docker exec "$DB" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done; sleep 2
docker exec -i "$DB" psql -U postgres -X -q -v ON_ERROR_STOP=1 -f /h/00_db.sql
b64() { printf '%s' "$1" | base64 | tr -d '=\n' | tr '/+' '_-'; }
H=$(b64 '{"alg":"HS256","typ":"JWT"}')
mk() { local p; p=$(b64 "{\"role\":\"$1\",\"iss\":\"supabase\",\"iat\":1,\"exp\":4102444800}"); printf '%s.%s.%s' "$H" "$p" "$(printf '%s.%s' "$H" "$p" | openssl dgst -sha256 -hmac "$SECRET" -binary | base64 | tr -d '=\n' | tr '/+' '_-')"; }
docker run -d --name "$ST" --network "$NET" -p "127.0.0.1:$SP:5000" \
  -e ANON_KEY="$(mk anon)" -e SERVICE_KEY="$(mk service_role)" -e AUTH_JWT_SECRET="$SECRET" -e PGRST_JWT_SECRET="$SECRET" \
  -e DATABASE_URL="postgres://postgres:local-test-only@$DB:5432/postgres" -e DB_INSTALL_ROLES=true \
  -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/tmp/storage -e TENANT_ID=stub -e REGION=local -e GLOBAL_S3_BUCKET=stub \
  -e FILE_SIZE_LIMIT=52428800 public.ecr.aws/supabase/storage-api:v1.112.34 >/dev/null
docker run -d --name "$PR" --network "$NET" -p "127.0.0.1:$RP:3000" \
  -e PGRST_DB_URI="postgres://authenticator:local-test-only@$DB:5432/postgres" -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$SECRET" public.ecr.aws/supabase/postgrest:v16.8 >/dev/null
for i in $(seq 1 60); do curl -fs "http://127.0.0.1:$SP/status" >/dev/null 2>&1 && curl -fs "http://127.0.0.1:$RP/" >/dev/null 2>&1 && break; sleep 2; done
curl -fs "http://127.0.0.1:$SP/status" >/dev/null || { echo "storage-api tidak siap"; docker logs "$ST" 2>&1 | tail -20; exit 1; }
cd "$ROOT" && node supabase/tests/storage_v1/v1_e2e.mjs "http://127.0.0.1:$SP" "http://127.0.0.1:$RP" "$SECRET"
node supabase/tests/storage_v1/s5_e2e.mjs "http://127.0.0.1:$SP" "http://127.0.0.1:$RP" "$SECRET"
