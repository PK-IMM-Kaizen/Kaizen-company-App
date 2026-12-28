#!/usr/bin/env bash
# Validasi Migrasi B (20261228000100) di Postgres lokal sekali pakai. Tidak pernah menyentuh Supabase:
# container dijalankan dengan --network none, tanpa port, dan dihapus otomatis (--rm).
#   bash supabase/tests/migration_b/run.sh
# Yang dijalankan: fixture produksi (sebelum B), Migrasi B dua kali, blok SQL §7.3/§7.4/§7.5 yang
# diambil langsung dari docs/security/SUPABASE_REMEDIATION_PLAN.md, dan uji akses per role.
# Exit code bukan nol bila ada uji FAIL.
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
MIG="$ROOT/supabase/migrations/20261228000100_dad_server_registration.sql"
DOC="$ROOT/docs/security/SUPABASE_REMEDIATION_PLAN.md"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Blok ```sql dari dokumen: §7.3 = 1, §7.4 = 2 dan 3, §7.5 = 4 (urutan blok sql di §7).
awk '/^## 7\./{on=1} on && /^```sql/{n++; f=sprintf("%s/doc_%d.sql", w, n); next} on && /^```/{f=""; next} f{print > f}' w="$WORK" "$DOC"
for i in 1 2 3 4; do [ -s "$WORK/doc_$i.sql" ] || { echo "blok sql §7 ke-$i tidak ditemukan di dokumen"; exit 1; }; done
cp "$MIG" "$WORK/b.sql"

if command -v cygpath >/dev/null 2>&1; then HERE_M="$(cygpath -m "$HERE")"; WORK_M="$(cygpath -m "$WORK")"; else HERE_M="$HERE"; WORK_M="$WORK"; fi
NAME="kaizen-migb-test-$$"
docker run -d --rm --name "$NAME" --network none -e POSTGRES_PASSWORD=local-test-only \
  -v "$HERE_M:/h:ro" -v "$WORK_M:/w:ro" postgres:17-alpine >/dev/null
trap 'docker stop "$NAME" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
until docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done
sleep 1

q() { local db="$1"; shift; docker exec -i "$NAME" psql -U postgres -d "$db" -X -q -v ON_ERROR_STOP=1 "$@"; }
for db in mb_bool mb_json mb_fail mb_pre mb_rb; do docker exec "$NAME" createdb -U postgres "$db"; done

report() { q "$1" -At -F ' | ' -c 'select * from t.report()'; }

echo "===== Varian produksi: site_settings.value boolean ====="
q mb_bool -v value_type=boolean -f /h/00_fixture_prod.sql
q mb_bool -f /h/10_helpers.sql
echo "--- §7.3 (sebelum B), dari dokumen:"; q mb_bool -x -f /w/doc_1.sql
q mb_bool -f /h/15_tests_before_b.sql
echo "--- Migrasi B (run 1)"; q mb_bool -f /w/b.sql
echo "--- Migrasi B (run 2, idempoten)"; q mb_bool -f /w/b.sql
echo "--- §7.4 struktur (sesudah B), dari dokumen:"; q mb_bool -x -f /w/doc_2.sql
echo "--- §7.4 simulasi anon / admin / tanpa role, dari dokumen:"; q mb_bool -At -f /w/doc_3.sql
q mb_bool -f /h/20_tests_after_b.sql
q mb_bool -f /h/25_tests_boolean.sql
BOOL="$(report mb_bool)"; echo "$BOOL"

echo; echo "===== Varian kompatibilitas: site_settings.value jsonb ====="
q mb_json -v value_type=jsonb -f /h/00_fixture_prod.sql
q mb_json -f /h/10_helpers.sql
q mb_json -f /w/b.sql
q mb_json -f /h/20_tests_after_b.sql
q mb_json -f /h/30_tests_jsonb.sql
JSON="$(report mb_json)"; echo "$JSON"

echo; echo "===== Transaksi gagal: duplikat bukti_pembayaran_path ====="
q mb_fail -v value_type=boolean -f /h/00_fixture_prod.sql
q mb_fail -c "update public.dad_registrations set bukti_pembayaran_path = '1700000000000-uji-satu.pdf'"
q mb_fail -f /h/90_snapshot.sql > "$WORK/fail_before.txt"
set +e; FAILOUT="$(q mb_fail -f /w/b.sql 2>&1)"; RC=$?; set -e
echo "exit code migrasi: $RC"; echo "$FAILOUT"
q mb_fail -f /h/90_snapshot.sql > "$WORK/fail_after.txt"
if [ "$RC" -ne 0 ] && diff -u "$WORK/fail_before.txt" "$WORK/fail_after.txt"; then FAILRES="PASS | transaksi gagal: migrasi ditolak dan keadaan identik dengan sebelum migrasi"
else FAILRES="FAIL | transaksi gagal: rc=$RC atau keadaan berubah"; fi
echo "$FAILRES"

echo; echo "===== Pemulihan §7.5 (dari dokumen) ====="
q mb_pre -v value_type=boolean -f /h/00_fixture_prod.sql
q mb_pre -f /h/90_snapshot.sql > "$WORK/pre.txt"
q mb_rb -v value_type=boolean -f /h/00_fixture_prod.sql
q mb_rb -f /w/b.sql
q mb_rb -f /w/doc_4.sql
q mb_rb -f /h/90_snapshot.sql > "$WORK/rb.txt"
RBDIFF="$(diff "$WORK/pre.txt" "$WORK/rb.txt" || true)"
echo "${RBDIFF:-<tidak ada perbedaan>}"
# Yang boleh tersisa (sengaja, lihat §7.5): index unik bukti.
if [ "$(grep -c '^[<>]' <<<"$RBDIFF" || true)" = "1" ] && grep -q '^> index|dad_registrations_bukti_path_key' <<<"$RBDIFF"; then
  RBRES="PASS | pemulihan §7.5: keadaan kembali sama seperti sebelum B, kecuali index bukti (disengaja)"
else RBRES="FAIL | pemulihan §7.5: keadaan berbeda dari sebelum B (lihat diff)"; fi
echo "$RBRES"

ALL="$BOOL"$'\n'"$JSON"$'\n'"$FAILRES"$'\n'"$RBRES"
echo; echo "TOTAL: $(grep -c '^PASS' <<<"$ALL") pass / $(grep -c '^FAIL' <<<"$ALL") fail"
! grep -q '^FAIL' <<<"$ALL"
