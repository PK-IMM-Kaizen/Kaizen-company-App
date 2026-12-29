#!/usr/bin/env bash
# Validasi migrasi 20261229000000_shared_rate_limit (O1–O3) di Postgres lokal sekali pakai.
# Tidak pernah menyentuh Supabase: container --network none, tanpa port, dihapus otomatis (--rm).
#   bash supabase/tests/rate_limit/run.sh
# Fixture: fixture produksi Migrasi B + bagian produksi lain (post_b/05_prod_extras.sql).
# Exit code bukan nol bila ada FAIL.
set -euo pipefail
export MSYS_NO_PATHCONV=1

HERE="$(cd "$(dirname "$0")" && pwd)"
SUPA="$(cd "$HERE/../.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then SUPA_M="$(cygpath -m "$SUPA")"; else SUPA_M="$SUPA"; fi
NAME="kaizen-ratelimit-test-$$"
docker run -d --rm --name "$NAME" --network none -e POSTGRES_PASSWORD=local-test-only \
  -v "$SUPA_M/tests:/t:ro" -v "$SUPA_M/migrations:/m:ro" -v "$SUPA_M/rollback:/rb:ro" \
  postgres:17-alpine >/dev/null
trap 'docker stop "$NAME" >/dev/null 2>&1 || true' EXIT
until docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null; do sleep 1; done
sleep 1

q() { docker exec -i "$NAME" psql -U postgres -d rl -X -q -v ON_ERROR_STOP=1 "$@"; }
qa() { docker exec -i "$NAME" psql -U postgres -d rl -X -q -At "$@"; }
M=20261229000000_shared_rate_limit
ADMIN=00000000-0000-0000-0000-00000000a001
R=""
chk() { if [ "$2" = "$3" ]; then R+="PASS | $1"$'\n'; else R+="FAIL | $1 (harap: $3, dapat: $2)"$'\n'; fi; }

# Satu insert aspirasi publik sebagai anon dalam transaksi sendiri (commit). Mencetak OK atau sqlstate.
asp() { # $1 = header JSON
  qa -v ON_ERROR_STOP=1 -c "set role anon" \
     -c "select set_config('request.jwt.claims', '{\"role\":\"anon\"}', false)" \
     -c "select set_config('request.headers', '$1', false)" \
     -c "insert into public.aspirations (nama, kategori, pesan, status) values ('Uji', 'uji', 'pesan uji', 'unread')" \
     >/dev/null 2>/tmp/err && echo OK || { grep -oE 'Terlalu banyak|terlalu banyak' /tmp/err || echo ERROR; } | head -1
}
asp_admin() {
  qa -v ON_ERROR_STOP=1 -c "set role authenticated" \
     -c "select set_config('request.jwt.claims', '{\"role\":\"authenticated\",\"sub\":\"$ADMIN\"}', false)" \
     -c "insert into public.aspirations (nama, kategori, pesan, status) values ('Admin', 'uji', 'pesan admin', 'unread')" \
     >/dev/null 2>&1 && echo OK || echo FAIL
}
hit() { qa -c "select public.rate_limit_hit('$1', $2, $3)"; }

docker exec "$NAME" createdb -U postgres rl
q -v value_type=boolean -f /t/migration_b/00_fixture_prod.sql
q -f /t/migration_b/10_helpers.sql
q -f /t/post_b/05_prod_extras.sql
# Policy insert publik seperti produksi (disederhanakan) dan satu akun admin.
q -c "create policy uji_public_submit on public.aspirations for insert to anon, authenticated with check (true)"
q -c "insert into auth.users (id, email) values ('$ADMIN', 'admin@test.local') on conflict do nothing"
q -c "update public.profiles set role = 'admin' where id = '$ADMIN'"
q -c "insert into public.profiles (id, email, role) values ('$ADMIN', 'admin@test.local', 'admin') on conflict (id) do update set role = 'admin'"

echo "-> $M (dua kali, idempoten)"
q -f "/m/$M.sql"; q -f "/m/$M.sql"

# Hak akses
chk "anon tidak bisa memanggil rate_limit_hit" "$(qa -c "select t.as_role('anon', null, \$\$select public.rate_limit_hit('x', 1, 60)::text\$\$)")" "ERR:42501"
chk "authenticated tidak bisa memanggil rate_limit_hit" "$(qa -c "select t.as_role('authenticated', '$ADMIN', \$\$select public.rate_limit_hit('x', 1, 60)::text\$\$)")" "ERR:42501"
chk "service_role bisa memanggil rate_limit_hit" "$(qa -c "select t.as_role('service_role', null, \$\$select public.rate_limit_hit('svc', 1, 60)::text\$\$)")" "true"
chk "anon tidak bisa membaca penghitung" "$(qa -c "select t.as_role('anon', null, \$\$select count(*)::text from private.rate_limit_counters\$\$)")" "ERR:42501"
chk "authenticated tidak bisa membaca penghitung" "$(qa -c "select t.as_role('authenticated', '$ADMIN', \$\$select count(*)::text from private.rate_limit_counters\$\$)")" "ERR:42501"

# Semantik batas dan jendela
chk "batas 3: hit 1-4 = t t t f" "$(hit k3 3 60)$(hit k3 3 60)$(hit k3 3 60)$(hit k3 3 60)" "tttf"
q -c "update private.rate_limit_counters set window_start = now() - interval '61 seconds' where key = 'k3'"
chk "jendela habis: hit berikutnya diizinkan lagi" "$(hit k3 3 60)" "t"
chk "jendela habis: hitungan mulai dari 1" "$(qa -c "select hits from private.rate_limit_counters where key = 'k3'")" "1"
chk "argumen tidak valid ditolak" "$(qa -c "select public.rate_limit_hit('', 1, 60)" 2>&1 | grep -c 'argumen tidak valid')" "1"

# B1: login menghitung kegagalan saja. peek = cek tanpa menambah, hit = catat kegagalan, reset = sesudah login berhasil.
peek() { qa -c "select public.rate_limit_peek('$1', $2, $3)"; }
chk "anon tidak bisa memanggil rate_limit_peek" "$(qa -c "select t.as_role('anon', null, \$\$select public.rate_limit_peek('x', 1, 60)::text\$\$)")" "ERR:42501"
chk "authenticated tidak bisa memanggil rate_limit_reset" "$(qa -c "select t.as_role('authenticated', '$ADMIN', \$\$select public.rate_limit_reset('x')::text\$\$)")" "ERR:42501"
chk "service_role bisa memanggil peek dan reset" "$(qa -c "select t.as_role('service_role', null, \$\$select public.rate_limit_peek('svc2', 1, 60)::text\$\$)")$(qa -c "select t.as_role('service_role', null, \$\$select public.rate_limit_reset('svc2')::text\$\$)")" "true"
chk "peek kunci baru: boleh, dan tidak membuat baris" "$(peek f1 3 900)$(qa -c "select count(*) from private.rate_limit_counters where key = 'f1'")" "t0"
chk "peek berulang tidak menambah hitungan" "$(peek f1 3 900)$(peek f1 3 900)$(peek f1 3 900)$(qa -c "select count(*) from private.rate_limit_counters where key = 'f1'")" "ttt0"
hit f1 3 900 >/dev/null; hit f1 3 900 >/dev/null
chk "2 kegagalan (batas 3): masih boleh mencoba" "$(peek f1 3 900)" "t"
hit f1 3 900 >/dev/null
chk "3 kegagalan (batas 3): diblokir" "$(peek f1 3 900)" "f"
chk "peek saat diblokir tidak menambah hitungan" "$(qa -c "select hits from private.rate_limit_counters where key = 'f1'")" "3"
q -c "update private.rate_limit_counters set window_start = now() - interval '899 seconds' where key = 'f1'"
chk "1 detik sebelum jendela 900 detik habis: masih diblokir" "$(peek f1 3 900)" "f"
q -c "update private.rate_limit_counters set window_start = now() - interval '901 seconds' where key = 'f1'"
chk "jendela 900 detik habis: boleh lagi" "$(peek f1 3 900)" "t"
chk "kegagalan pertama sesudah jendela habis mulai dari 1" "$(hit f1 3 900)$(qa -c "select hits from private.rate_limit_counters where key = 'f1'")" "t1"
hit f2 3 900 >/dev/null; hit f2 3 900 >/dev/null; hit f2 3 900 >/dev/null
qa -c "select public.rate_limit_reset('f2')" >/dev/null
chk "reset menghapus penghitung kunci itu saja" "$(peek f2 3 900)$(qa -c "select count(*) from private.rate_limit_counters where key in ('f1','f2')")" "t1"
chk "peek/reset argumen tidak valid ditolak" "$(qa -c "select public.rate_limit_peek('k', 0, 60)" 2>&1 | grep -c 'argumen tidak valid')$(qa -c "select public.rate_limit_reset('')" 2>&1 | grep -c 'argumen tidak valid')" "11"

# Paralel: 20 panggilan serentak, batas 10 -> tepat 10 diizinkan
for i in $(seq 1 20); do hit par 10 600 > "/tmp/par.$$.$i" & done; wait
chk "paralel 20 hit, batas 10: tepat 10 diizinkan" "$(cat /tmp/par.$$.* | grep -c '^t$')" "10"
rm -f /tmp/par.$$.*

# Aspirasi publik (O2)
A='{"cf-connecting-ip":"203.0.113.5","x-forwarded-for":"198.51.100.9"}'
B='{"x-forwarded-for":"198.51.100.20, 10.0.0.1"}'
r=""; for i in 1 2 3 4 5; do r+="$(asp "$A")"; done
chk "IP A: 5 aspirasi pertama diterima" "$r" "OKOKOKOKOK"
chk "IP A: aspirasi ke-6 ditolak" "$(asp "$A")" "Terlalu banyak"
chk "IP B (x-forwarded-for) tetap diterima" "$(asp "$B")" "OK"
chk "baris yang ditolak tidak tersimpan" "$(qa -c "select count(*) from public.aspirations")" "6"
r=""; for i in 1 2 3 4 5 6 7; do r+="$(asp '{}')"; done
chk "tanpa header IP: tidak berbagi kunci per-IP (7 diterima)" "$r" "OKOKOKOKOKOKOK"
chk "kunci tidak memuat IP mentah" "$(qa -c "select count(*) from private.rate_limit_counters where key like '%203.0.113%' or key like '%198.51.100%'")" "0"
q -c "update private.rate_limit_counters set hits = 60 where key = 'aspirasi-global'"
chk "batas global 60/jam: aspirasi berikutnya ditolak" "$(asp "$B")" "terlalu banyak"
chk "admin tidak dibatasi saat batas global penuh" "$(asp_admin)" "OK"

# Rollback
q -f /rb/20261229000000_down.sql
chk "rollback: fungsi hilang" "$(qa -c "select count(*) from pg_proc where proname in ('rate_limit_hit', 'rate_limit_peek', 'rate_limit_reset', 'aspirations_rate_limit')")" "0"
chk "rollback: tabel penghitung hilang" "$(qa -c "select to_regclass('private.rate_limit_counters') is null")" "t"
chk "rollback: insert aspirasi kembali tanpa batas" "$(asp "$A")" "OK"
q -f "/m/$M.sql"
chk "migrasi ulang sesudah rollback berhasil" "$(hit again 1 60)" "t"

printf '%s' "$R"
echo "TOTAL: $(grep -c '^PASS' <<<"$R") pass / $(grep -c '^FAIL' <<<"$R") fail"
! grep -q '^FAIL' <<<"$R"
