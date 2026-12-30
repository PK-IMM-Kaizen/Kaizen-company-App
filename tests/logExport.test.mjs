// Ekspor CSV bulanan system_logs (retensi): penyamaran data dan hak akses. Jalankan: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeSupabase, jsonRequest } from './helpers/fake-supabase.mjs'

const { monthRange, scrubText, toCsv } = await import('../src/lib/logExport.ts')
const exportRoute = await import('../src/app/api/system-logs/export/route.ts')

const SUPER = { id: '11111111-1111-4111-8111-111111111111', email: 'super@test.local' }
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', email: 'admin@test.local' }

test('monthRange: hanya YYYY-MM valid, rentang UTC setengah terbuka', () => {
    assert.deepEqual(monthRange('2026-12'), { start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' })
    for (const bad of [null, '', '2026-13', '2026-1', '26-12', '2026-12-01', "2026-12' or 1=1", '1999-01']) assert.equal(monthRange(bad), null, bad)
})

test('scrubText: IP, user-agent, token, dan secret disamarkan', () => {
    const old = 'Gagal login percobaan ke-1/3 (IP: 203.0.113.9, UA: Mozilla/5.0 (Windows NT 10.0) Chrome/131)'
    const out = scrubText(old)
    assert.ok(!out.includes('203.0.113.9') && !out.includes('Mozilla'), out)
    assert.match(out, /^Gagal login percobaan ke-1\/3/)
    assert.ok(!scrubText('akses dari 2001:db8:85a3::8a2e:370:7334').includes('2001:db8'))
    for (const s of ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'sb_secret_abcdef123', 'Bearer abcdefghijkl123', 'password=Rahasia123', 'token: xyz123abc']) {
        assert.ok(!scrubText(`isi ${s} akhir`).includes(s.split(/[ :=]/).pop()), s)
    }
    assert.equal(scrubText('Sumber: ip_0123456789abcdef, Chrome/Windows'), 'Sumber: ip_0123456789abcdef, Chrome/Windows')
    assert.ok(!scrubText('dari 2001:db8::1 dan fe80:0:0:0:1:2:3:4').match(/2001:db8|fe80/))
    assert.equal(scrubText('Agenda pukul 10:30:45, ruang 3'), 'Agenda pukul 10:30:45, ruang 3')
    // Format log login lama yang sebenarnya: UA browser berisi kurung di tengah.
    const realUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    const legacy = `Gagal login percobaan ke-2/3 (IP: 198.51.100.4, UA: ${realUa})`
    assert.equal(scrubText(legacy), 'Gagal login percobaan ke-2/3 (IP: [ip disamarkan], UA: [disamarkan])')
    assert.equal(scrubText('Pengurus berhasil masuk dashboard dengan role: admin (IP: 198.51.100.4)'), 'Pengurus berhasil masuk dashboard dengan role: admin (IP: [ip disamarkan])')
})

test('toCsv: header tetap, kutip benar, formula injection dinetralkan', () => {
    const csv = toCsv([{ created_at: '2026-12-01T01:02:03Z', action: '=HYPERLINK("x")', module: null, type: 'news', user_email: 'a@x', target: 'Judul "kutip"', details: null }])
    const [head, line] = csv.replace(/^\uFEFF/, '').split('\r\n')
    assert.equal(head, 'waktu_utc,aksi,modul,tipe,aktor,target,keterangan')
    assert.equal(line, `"2026-12-01T01:02:03.000Z","'=HYPERLINK(""x"")","","news","a@x","Judul ""kutip""",""`)
})

function fake(session) {
    const f = createFakeSupabase({
        session,
        profiles: { [SUPER.id]: { role: 'superadmin' }, [ADMIN.id]: { role: 'admin' } },
        users: { [SUPER.id]: { email: SUPER.email }, [ADMIN.id]: { email: ADMIN.email } },
    })
    f.logs.push(
        { created_at: '2026-11-30T23:59:59.000Z', action: 'Login Berhasil', module: 'Autentikasi', type: 'users', user_email: 'a@x', target: 'Dashboard Panel', details: 'nov' },
        { created_at: '2026-12-05T10:00:00.000Z', action: 'Login Gagal', module: 'Autentikasi', type: 'users', user_email: 'b@x', target: 'Dashboard Panel', details: 'Gagal (IP: 198.51.100.4, UA: curl/8)' },
        { created_at: '2027-01-01T00:00:00.000Z', action: 'menghapus', module: null, type: 'news', user_email: 'a@x', target: 'x', details: 'jan' },
    )
    return f
}

test('ekspor: superadmin mendapat CSV bulan yang diminta saja, IP disamarkan', async () => {
    fake(SUPER)
    const res = await exportRoute.GET(jsonRequest('GET', '/api/system-logs/export?bulan=2026-12'))
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /^text\/csv/)
    assert.match(res.headers.get('content-disposition'), /filename="system-logs-2026-12\.csv"/)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    const body = await res.text()
    assert.equal(body.trim().split('\r\n').length, 2, 'header + 1 baris Desember')
    assert.ok(body.includes('Login Gagal') && !body.includes('nov') && !body.includes('jan'))
    assert.ok(!body.includes('198.51.100.4'))
})

test('ekspor: admin, tanpa sesi, dan bulan tidak valid ditolak', async () => {
    fake(ADMIN)
    assert.equal((await exportRoute.GET(jsonRequest('GET', '/api/system-logs/export?bulan=2026-12'))).status, 403)
    fake(null)
    assert.equal((await exportRoute.GET(jsonRequest('GET', '/api/system-logs/export?bulan=2026-12'))).status, 401)
    fake(SUPER)
    assert.equal((await exportRoute.GET(jsonRequest('GET', '/api/system-logs/export?bulan=2026-1'))).status, 400)
})
