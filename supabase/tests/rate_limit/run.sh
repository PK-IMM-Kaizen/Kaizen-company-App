#!/usr/bin/env bash
# Validasi migrasi 20261231000000_shared_rate_limit (O1–O3) di Postgres lokal sekali pakai.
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
M=20261231000000_shared_rate_limit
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

# B1/M1: login memesan slot secara atomik (reserve), lalu commit (gagal) atau release (berhasil/gangguan).
res() { qa -c "select coalesce(public.rate_limit_reserve('$1', $2, ${3:-null}, ${4:-null}, ${5:-900})::text, 'BLOCK')"; }
rel() { qa -c "select public.rate_limit_release(${1:-null}::uuid)"; }
com() { qa -c "select public.rate_limit_commit('$1'::uuid)"; }
h() { v=$(qa -c "select hits from private.rate_limit_counters where key = '$1'"); echo "${v:-0}"; }
nres() { qa -c "select count(*) from private.rate_limit_reservations"; }
for f in "rate_limit_reserve('x', 1, null, null, 60)" "rate_limit_release(gen_random_uuid())" "rate_limit_commit(gen_random_uuid())" "rate_limit_reset('x')"; do
  chk "anon tidak bisa memanggil ${f%%(*}" "$(qa -c "select t.as_role('anon', null, \$\$select public.$f::text\$\$)")" "ERR:42501"
  chk "authenticated tidak bisa memanggil ${f%%(*}" "$(qa -c "select t.as_role('authenticated', '$ADMIN', \$\$select public.$f::text\$\$)")" "ERR:42501"
done
chk "service_role bisa memanggil reserve/release/commit" "$(qa -c "select t.as_role('service_role', null, \$\$select (public.rate_limit_reserve('svc-i', 1, 'svc-e', 1, 60) is not null)::text || public.rate_limit_release(gen_random_uuid())::text || public.rate_limit_commit(gen_random_uuid())::text\$\$)")" "truefalsefalse"
chk "anon tidak bisa membaca tabel reservasi" "$(qa -c "select t.as_role('anon', null, \$\$select count(*)::text from private.rate_limit_reservations\$\$)")" "ERR:42501"

id=$(res ip1 30 "'em1'" 10)
chk "reserve: mengembalikan uuid, IP dan email masing-masing +1" "$( [[ $id =~ ^[0-9a-f-]{36}$ ]] && echo uuid)/$(h ip1)/$(h em1)/$(nres)" "uuid/1/1/1"
chk "release: slot kembali (0/0), reservasi hilang" "$(rel "'$id'")/$(h ip1)/$(h em1)/$(nres)" "t/0/0/0"
chk "release berulang: false, tidak mengurangi lagi" "$(res ip1 30 "'em1'" 10 >/dev/null; rel "'$id'")/$(h ip1)/$(h em1)" "f/1/1"
chk "release id acak / null: false, tidak berubah" "$(rel "'$(qa -c 'select gen_random_uuid()')'")$(rel)/$(h ip1)/$(h em1)" "ff/1/1"
id2=$(res ip1 30 "'em1'" 10)
chk "commit: true, slot tetap terhitung" "$(com "$id2")/$(h ip1)/$(h em1)" "t/2/2"
chk "release sesudah commit: false, tidak mengurangi" "$(rel "'$id2'")/$(h ip1)/$(h em1)" "f/2/2"

# Batas email 3 lintas IP; yang diblokir tidak menambah apa pun
for i in 1 2 3; do com "$(res "ipe$i" 30 "'em3'" 3)" >/dev/null; done
chk "batas email 3: reservasi ke-4 (IP baru) diblokir" "$(res ipe4 30 "'em3'" 3)" "BLOCK"
chk "diblokir: email tetap 3, IP baru tidak bertambah" "$(h em3)/$(h ipe4)" "3/0"
# Batas IP 2 untuk email apa pun; tanpa email (format salah) hanya IP
com "$(res ipx 2 "'a1'" 10)" >/dev/null; com "$(res ipx 2)" >/dev/null
chk "batas IP 2: email lain diblokir; tanpa email hanya menghitung IP" "$(res ipx 2 "'a3'" 10)/$(h ipx)/$(h a3)" "BLOCK/2/0"
# Jendela 900 detik
q -c "update private.rate_limit_counters set window_start = now() - interval '899 seconds' where key = 'em3'"
chk "1 detik sebelum jendela habis: masih diblokir" "$(res ipe5 30 "'em3'" 3)" "BLOCK"
q -c "update private.rate_limit_counters set window_start = now() - interval '901 seconds' where key = 'em3'"
id3=$(res ipe6 30 "'em3'" 3)
chk "jendela habis: boleh lagi, hitungan mulai dari 1" "$( [ "$id3" != BLOCK ] && echo ok)/$(h em3)" "ok/1"
# Release tidak mengurangi jendela baru
id4=$(res ipw 30 "'emw'" 10)
q -c "update private.rate_limit_counters set window_start = now() - interval '901 seconds' where key in ('ipw','emw')"
com "$(res ipw 30 "'emw'" 10)" >/dev/null
chk "release reservasi jendela lama tidak mengurangi jendela baru" "$(rel "'$id4'")/$(h ipw)/$(h emw)" "t/1/1"
# Reservasi kedaluwarsa (proses mati): slot tetap terhitung sampai jendela habis, release tidak berlaku
id5=$(res ipz 30 "'emz'" 10)
q -c "update private.rate_limit_reservations set expires_at = now() - interval '1 second' where id = '$id5'"
chk "reservasi kedaluwarsa: release false, slot tetap terhitung" "$(rel "'$id5'")/$(h ipz)/$(h emz)" "f/1/1"
q -c "update private.rate_limit_counters set window_start = now() - interval '901 seconds' where key = 'emz'"
chk "sesudah jendela habis slot yang tertinggal tidak menghalangi (batas 1)" "$( [ "$(res ipz2 30 "'emz'" 1)" != BLOCK ] && echo ok)" "ok"
# Reset
qa -c "select public.rate_limit_reset('em1')" >/dev/null
chk "reset menghapus penghitung email itu saja" "$(h em1)/$(h ip1)" "0/2"
chk "argumen tidak valid ditolak" "$(qa -c "select public.rate_limit_reserve('', 1, null, null, 60)" 2>&1 | grep -c 'argumen tidak valid')$(qa -c "select public.rate_limit_reserve('k', 1, 'k', 1, 60)" 2>&1 | grep -c 'argumen tidak valid')$(qa -c "select public.rate_limit_reserve('k', 1, 'e', 0, 60)" 2>&1 | grep -c 'argumen tidak valid')$(qa -c "select public.rate_limit_reset('')" 2>&1 | grep -c 'argumen tidak valid')" "1111"

# Paralel (M1): 40 reservasi serentak untuk satu email dari 40 IP, batas email 10 -> tepat 10
for i in $(seq 1 40); do res "pip$i" 30 "'pem'" 10 > "/tmp/pr.$$.$i" & done; wait
chk "paralel 40 IP, satu email, batas 10: tepat 10 slot" "$(cat /tmp/pr.$$.* | grep -vc BLOCK)/$(h pem)/$(nres_pem=$(qa -c "select count(*) from private.rate_limit_reservations where email_key = 'pem'"); echo $nres_pem)" "10/10/10"
rm -f /tmp/pr.$$.*
# Paralel: 40 serentak dari satu IP ke 40 email, batas IP 30 -> tepat 30
for i in $(seq 1 40); do res pipx 30 "'pe$i'" 10 > "/tmp/pr.$$.$i" & done; wait
chk "paralel satu IP, 40 email, batas IP 30: tepat 30 slot" "$(cat /tmp/pr.$$.* | grep -vc BLOCK)/$(h pipx)" "30/30"
rm -f /tmp/pr.$$.*
# Paralel campuran: 20 siklus serentak, separuh berhasil (release) dan separuh gagal (commit), batas 10.
# Penghitung akhir harus sama dengan jumlah commit yang mendapat slot, tidak pernah lebih dari 10.
for i in $(seq 1 20); do ( r=$(res "pmx$i" 30 "'pmix'" 10); [ "$r" = BLOCK ] && echo B || { if [ $((i%2)) = 0 ]; then rel "'$r'" >/dev/null; echo R; else com "$r" >/dev/null; echo C; fi; } ) > "/tmp/pr.$$.$i" & done; wait
C=$(cat /tmp/pr.$$.* | grep -c '^C$'); rm -f /tmp/pr.$$.*
chk "paralel berhasil+gagal: penghitung = jumlah commit, <= 10, tanpa reservasi tersisa" "$( [ "$(h pmix)" = "$C" ] && [ "$C" -le 10 ] && echo ok)/$(qa -c "select count(*) from private.rate_limit_reservations where email_key = 'pmix'")" "ok/0"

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
# Sumber IP hanya cf-connecting-ip yang valid; header lain dan nilai rusak tidak membuat kunci per IP.
nk() { qa -c "select count(*) from private.rate_limit_counters where key like 'aspirasi-ip:%'"; }
K0=$(nk)
chk "XFF palsu berganti-ganti tanpa cf: tidak membuat kunci per IP" "$(for i in 1 2 3; do asp "{\"x-forwarded-for\":\"192.0.2.$i\"}" >/dev/null; done; nk)" "$K0"
chk "x-real-ip palsu tanpa cf: tidak membuat kunci per IP" "$(asp '{"x-real-ip":"192.0.2.77"}' >/dev/null; nk)" "$K0"
chk "cf-connecting-ip kosong: diterima, tanpa kunci per IP" "$(asp '{"cf-connecting-ip":"   "}')/$(nk)" "OK/$K0"
chk "cf-connecting-ip malformed: diterima, tanpa kunci per IP" "$(asp '{"cf-connecting-ip":"bukan-ip"}')$(asp '{"cf-connecting-ip":"203.0.113.5, 198.51.100.1"}')/$(nk)" "OKOK/$K0"
chk "cf-connecting-ip sangat panjang: diterima, tanpa kunci per IP" "$(asp "{\"cf-connecting-ip\":\"$(printf '1%.0s' $(seq 1 300))\"}")/$(nk)" "OK/$K0"
chk "request.headers bukan JSON: diterima (batas global saja)" "$(asp 'bukan json')" "OK"
chk "IP A dengan XFF berbeda tetap terkena batas per IP" "$(asp '{"cf-connecting-ip":"203.0.113.5","x-forwarded-for":"192.0.2.200"}')" "Terlalu banyak"
chk "IP A dengan spasi atau /32 dianggap IP yang sama" "$(asp '{"cf-connecting-ip":" 203.0.113.5 "}')$(asp '{"cf-connecting-ip":"203.0.113.5/32"}')" "Terlalu banyakTerlalu banyak"
r=""; for i in 1 2 3 4 5; do r+="$(asp '{"cf-connecting-ip":"2001:DB8::1"}')"; done
chk "IPv6 huruf besar dan kecil satu kunci: ke-6 ditolak" "$r$(asp '{"cf-connecting-ip":"2001:db8::1"}')" "OKOKOKOKOKTerlalu banyak"
q -c "update private.rate_limit_counters set hits = 299 where key = 'aspirasi-global'"
chk "batas global 300/jam: aspirasi ke-300 diterima" "$(asp '{}')" "OK"
chk "batas global 300/jam: aspirasi ke-301 ditolak" "$(asp '{}')" "terlalu banyak"
chk "admin tidak dibatasi saat batas global penuh" "$(asp_admin)" "OK"

# Rollback
q -f /rb/20261231000000_down.sql
chk "rollback: fungsi hilang" "$(qa -c "select count(*) from pg_proc where proname in ('rate_limit_hit', 'rate_limit_reserve', 'rate_limit_release', 'rate_limit_commit', 'rate_limit_reset', 'aspirations_rate_limit')")" "0"
chk "rollback: tabel penghitung dan reservasi hilang" "$(qa -c "select to_regclass('private.rate_limit_counters') is null and to_regclass('private.rate_limit_reservations') is null")" "t"
chk "rollback: schema private dan is_admin() tetap ada" "$(qa -c "select to_regprocedure('private.is_admin()') is not null")" "t"
chk "rollback: insert aspirasi kembali tanpa batas" "$(asp "$A")" "OK"
q -f "/m/$M.sql"
chk "migrasi ulang sesudah rollback berhasil" "$(hit again 1 60)" "t"

printf '%s' "$R"
echo "TOTAL: $(grep -c '^PASS' <<<"$R") pass / $(grep -c '^FAIL' <<<"$R") fail"
! grep -q '^FAIL' <<<"$R"
