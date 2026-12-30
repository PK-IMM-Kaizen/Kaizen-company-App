// Identitas sumber audit (Fase 2): HMAC IP dan ringkasan user-agent. Jalankan: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeSupabase, jsonRequest } from './helpers/fake-supabase.mjs'

const SECRET = 'test-only-login-guard-secret-0123456789abcdef'
process.env.LOGIN_GUARD_SECRET = SECRET
const { hashIp, summarizeUserAgent, DEVICE_LABELS } = await import('../src/lib/auditSource.ts')
const users = await import('../src/app/api/users/route.ts')
const login = await import('../src/app/api/auth/login/route.ts')

const SUPER = { id: '11111111-1111-4111-8111-111111111111', email: 'super@test.local' }
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', email: 'admin@test.local' }
const IP = '203.0.113.77'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

test('hashIp: stabil, berformat tetap, bergantung pada secret, tanpa IP mentah', () => {
    const h = hashIp(IP)
    assert.match(h, /^ip_[0-9a-f]{16}$/)
    assert.equal(hashIp(IP), h, 'IP sama menghasilkan nilai sama (bisa dicocokkan antar-entri)')
    assert.equal(hashIp(' 203.0.113.77 '), h)
    assert.notEqual(hashIp('203.0.113.78'), h)
    assert.notEqual(hashIp(IP, 'secret-lain'), h, 'secret lain, nilai lain')
    assert.ok(!h.includes('203') && !h.includes(SECRET))
})

test('hashIp: tanpa secret atau IP tidak diketahui menghasilkan null', () => {
    assert.equal(hashIp(IP, ''), null)
    assert.equal(hashIp('unknown'), null)
    assert.equal(hashIp(''), null)
    assert.equal(hashIp(null), null)
    assert.equal(hashIp('x'.repeat(65)), null)
})

test('summarizeUserAgent: hanya keluarga browser dan OS dari daftar tetap', () => {
    assert.equal(summarizeUserAgent(UA), 'Chrome/Windows')
    assert.equal(summarizeUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'), 'Safari/iOS')
    assert.equal(summarizeUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge/Windows')
    assert.equal(summarizeUserAgent('Mozilla/5.0 (Linux; Android 14) Firefox/128.0'), 'Firefox/Android')
    assert.equal(summarizeUserAgent('curl/8.5.0'), 'Skrip/Lainnya')
    assert.equal(summarizeUserAgent(null), 'Lainnya/Lainnya')
    assert.equal(summarizeUserAgent('<script>alert(1)</script> token=abc'), 'Lainnya/Lainnya')
    for (const ua of [UA, 'curl/8', '', 'Opera OPR/1 Macintosh']) assert.ok(DEVICE_LABELS.has(summarizeUserAgent(ua)))
})

function fakeWith(session) {
    return createFakeSupabase({
        session,
        profiles: { [SUPER.id]: { role: 'superadmin' }, [ADMIN.id]: { role: 'admin' } },
        users: { [SUPER.id]: { email: SUPER.email }, [ADMIN.id]: { email: ADMIN.email } },
        passwords: { [SUPER.email]: 'KataSandiBenar123' },
    })
}
const headers = { 'x-forwarded-for': `${IP}, 10.0.0.1`, 'user-agent': UA }

test('log audit akun menyimpan sumber HMAC, bukan IP atau user-agent mentah', async () => {
    const fake = fakeWith(SUPER)
    const res = await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`, undefined, headers))
    assert.equal(res.status, 200)
    assert.equal(fake.logs.length, 1)
    const d = JSON.parse(fake.logs[0].details)
    assert.deepEqual(d.sumber, { ip_hmac: hashIp(IP), perangkat: 'Chrome/Windows' })
    const dump = JSON.stringify(fake.logs)
    assert.ok(!dump.includes(IP) && !dump.includes('Mozilla') && !dump.includes(SECRET))
})

test('sumber tidak bisa dipalsukan lewat body request', async () => {
    const fake = fakeWith(SUPER)
    await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`, { sumber: { ip_hmac: 'ip_0000000000000000' } }, headers))
    assert.equal(JSON.parse(fake.logs[0].details).sumber.ip_hmac, hashIp(IP))
})

test('log login (berhasil dan gagal) tidak lagi memuat IP atau user-agent mentah', async () => {
    const fake = fakeWith(null)
    const body = password => ({ email: SUPER.email, password })
    assert.equal((await login.POST(jsonRequest('POST', '/api/auth/login', body('Salah999xx'), headers))).status, 401)
    assert.equal((await login.POST(jsonRequest('POST', '/api/auth/login', body('KataSandiBenar123'), headers))).status, 200)
    assert.equal(fake.logs.length, 2)
    for (const log of fake.logs) {
        assert.ok(log.details.includes(`Sumber: ${hashIp(IP)}, Chrome/Windows`), log.details)
        assert.ok(!log.details.includes(IP) && !log.details.includes('Mozilla'))
    }
})
