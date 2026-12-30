// Unit test login guard. Jalankan: npm test  (Node 24 menjalankan file .ts langsung).
import { test, mock, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
    MAX_LOGIN_ATTEMPTS,
    getClientIp,
    LOCKOUT_DURATION_MS,
    MAX_REQUESTS_PER_MINUTE,
    GUARD_COOKIE_NAME,
    GUARD_COOKIE_OPTIONS,
    DEVICE_COOKIE_NAME,
    DEVICE_COOKIE_OPTIONS,
    DEVICE_TRUST_MS,
    checkIpBurstRateLimit,
    isCredentialRejection,
    isTrustedDevice,
    signTrustedDevice,
    clearFailedAttempts,
    getLockoutStatus,
    isGuardSecretConfigured,
    recordFailedAttempt,
    signToken,
    verifyToken,
} from '../src/lib/loginGuard.ts'

// State guard disimpan di memori modul: tiap test memakai IP/email sendiri.
let n = 0
const fresh = () => ({ ip: `10.0.0.${++n}`, email: `user${n}@test.local` })
const cookieHeader = signed => `${GUARD_COOKIE_NAME}=${encodeURIComponent(signed)}`

beforeEach(() => mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 }))
afterEach(() => mock.timers.reset())

test('lockout setelah 3 kali gagal, sisa percobaan berkurang sebelumnya', () => {
    const { ip, email } = fresh()
    assert.equal(MAX_LOGIN_ATTEMPTS, 3)
    const a1 = recordFailedAttempt(ip, email)
    assert.deepEqual([a1.locked, a1.attemptsLeft], [false, 2])
    const a2 = recordFailedAttempt(ip, email)
    assert.deepEqual([a2.locked, a2.attemptsLeft], [false, 1])
    const a3 = recordFailedAttempt(ip, email)
    assert.deepEqual([a3.locked, a3.attemptsLeft, a3.remainingSeconds], [true, 0, LOCKOUT_DURATION_MS / 1000])
    assert.equal(getLockoutStatus(ip, email).locked, true)
})

test('lockout berlaku per email walau IP berganti, dan per IP walau email berganti', () => {
    const { ip, email } = fresh()
    for (let i = 0; i < 3; i++) recordFailedAttempt(ip, email)
    assert.equal(getLockoutStatus('192.168.99.1', email).locked, true)
    assert.equal(getLockoutStatus(ip, 'lain@test.local').locked, true)
})

test('lockout selesai setelah 5 menit dan hitungan mulai dari nol', () => {
    const { ip, email } = fresh()
    for (let i = 0; i < 3; i++) recordFailedAttempt(ip, email)
    mock.timers.tick(LOCKOUT_DURATION_MS - 1000)
    assert.equal(getLockoutStatus(ip, email).locked, true)
    mock.timers.tick(1000)
    const s = getLockoutStatus(ip, email)
    assert.deepEqual([s.locked, s.attemptsLeft], [false, 3])
})

test('login berhasil menghapus catatan gagal', () => {
    const { ip, email } = fresh()
    recordFailedAttempt(ip, email)
    recordFailedAttempt(ip, email)
    clearFailedAttempts(ip, email)
    assert.equal(getLockoutStatus(ip, email).attemptsLeft, 3)
})

test('cookie guard yang valid membawa status lockout ke instance lain', () => {
    const { ip, email } = fresh()
    let last
    for (let i = 0; i < 3; i++) last = recordFailedAttempt(ip, email)
    const other = fresh()
    assert.equal(getLockoutStatus(other.ip, other.email, cookieHeader(last.signedCookie)).locked, true)
})

test('cookie guard yang diubah isinya ditolak', () => {
    const { ip, email } = fresh()
    let last
    for (let i = 0; i < 3; i++) last = recordFailedAttempt(ip, email)
    const [, sig] = last.signedCookie.split('.')
    const forged = Buffer.from(JSON.stringify({ c: 3, l: Date.now() + 10 ** 9, exp: Date.now() + 10 ** 9 })).toString('base64url')
    const other = fresh()
    assert.equal(getLockoutStatus(other.ip, other.email, cookieHeader(`${forged}.${sig}`)).locked, false)
})

test('cookie tidak valid diabaikan tanpa error', () => {
    const { ip, email } = fresh()
    for (const raw of ['', 'abc', 'a.b.c', '.sig', 'payload.', '%%%', 'eyJ4Ijox.bad']) {
        const s = getLockoutStatus(ip, email, cookieHeader(raw))
        assert.deepEqual([s.locked, s.attemptsLeft], [false, 3], raw)
    }
})

test('cookie guard kedaluwarsa diabaikan', () => {
    const { ip, email } = fresh()
    const first = recordFailedAttempt(ip, email)
    const other = fresh()
    assert.equal(getLockoutStatus(other.ip, other.email, cookieHeader(first.signedCookie)).attemptsLeft, 2)
    mock.timers.tick(LOCKOUT_DURATION_MS * 2 + 60_001)
    assert.equal(getLockoutStatus(other.ip, other.email, cookieHeader(first.signedCookie)).attemptsLeft, 3)
})

test('opsi cookie guard: httpOnly, sameSite lax, path /, maxAge 10 menit', () => {
    assert.deepEqual(
        { ...GUARD_COOKIE_OPTIONS, secure: undefined },
        { httpOnly: true, sameSite: 'lax', secure: undefined, path: '/', maxAge: (LOCKOUT_DURATION_MS / 1000) * 2 }
    )
})

test('signToken/verifyToken: valid, diubah, kedaluwarsa', () => {
    const t = signToken({ p: 'x', exp: Date.now() + 1000 })
    assert.equal(verifyToken(t)?.p, 'x')
    const [body, sig] = t.split('.')
    assert.equal(verifyToken(`${body}x.${sig}`), null)
    assert.equal(verifyToken(`${body}.${sig.slice(0, -2)}AA`), null)
    mock.timers.tick(1001)
    assert.equal(verifyToken(t), null)
    assert.equal(verifyToken(signToken({ exp: 'never' })), null)
})

test('rate limit IP: 12 per menit, ke-13 ditolak, reset setelah jendela berakhir', () => {
    const { ip } = fresh()
    for (let i = 0; i < MAX_REQUESTS_PER_MINUTE; i++) assert.equal(checkIpBurstRateLimit(ip).allowed, true)
    const blocked = checkIpBurstRateLimit(ip)
    assert.equal(blocked.allowed, false)
    assert.ok(blocked.retryAfterSec >= 1 && blocked.retryAfterSec <= 60)
    mock.timers.tick(60_001)
    assert.equal(checkIpBurstRateLimit(ip).allowed, true)
})

test('rate limit per scope tidak saling mengganggu', () => {
    const { ip } = fresh()
    const opts = { scope: 'dad-prepare', max: 5, windowMs: 600_000 }
    for (let i = 0; i < 5; i++) assert.equal(checkIpBurstRateLimit(ip, opts).allowed, true)
    assert.equal(checkIpBurstRateLimit(ip, opts).allowed, false)
    assert.equal(checkIpBurstRateLimit(ip).allowed, true)
    mock.timers.tick(599_000)
    assert.equal(checkIpBurstRateLimit(ip, opts).allowed, false)
})

// Sumber secret HMAC (O15): hanya LOGIN_GUARD_SECRET, tidak pernah service role key.
const hmac = (secret, body) => crypto.createHmac('sha256', secret).update(body).digest('base64url')
function setEnv(env) {
    for (const [k, v] of Object.entries(env)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
    }
}
function withEnv(env, fn) {
    const saved = { LOGIN_GUARD_SECRET: process.env.LOGIN_GUARD_SECRET, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY }
    setEnv(env)
    try { fn() } finally { setEnv(saved) }
}

test('secret: tanpa LOGIN_GUARD_SECRET, tanda tangan bukan HMAC service role key', () => {
    withEnv({ LOGIN_GUARD_SECRET: undefined, SUPABASE_SERVICE_ROLE_KEY: 'service-key-uji' }, () => {
        assert.equal(isGuardSecretConfigured(), false)
        const [body, sig] = signToken({ exp: Date.now() + 1000 }).split('.')
        assert.notEqual(sig, hmac('service-key-uji', body))
    })
})

test('secret: LOGIN_GUARD_SECRET dipakai sebagai kunci HMAC', () => {
    withEnv({ LOGIN_GUARD_SECRET: 'guard-uji-a', SUPABASE_SERVICE_ROLE_KEY: 'service-key-uji' }, () => {
        assert.equal(isGuardSecretConfigured(), true)
        const [body, sig] = signToken({ exp: Date.now() + 1000 }).split('.')
        assert.equal(sig, hmac('guard-uji-a', body))
    })
})

test('secret: token lama ditolak setelah LOGIN_GUARD_SECRET diganti', () => {
    let t
    withEnv({ LOGIN_GUARD_SECRET: 'guard-uji-a' }, () => {
        t = signToken({ p: 'x', exp: Date.now() + 1000 })
        assert.equal(verifyToken(t)?.p, 'x')
    })
    withEnv({ LOGIN_GUARD_SECRET: 'guard-uji-b' }, () => assert.equal(verifyToken(t), null))
})

const deviceCookie = token => `other=1; ${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}`

test('perangkat tepercaya: sah untuk email yang sama (tanpa peka huruf/spasi), tidak untuk email lain', () => {
    const token = signTrustedDevice('Admin@Test.Local')
    assert.equal(isTrustedDevice(deviceCookie(token), 'admin@test.local'), true)
    assert.equal(isTrustedDevice(deviceCookie(token), ' ADMIN@test.local '), true)
    assert.equal(isTrustedDevice(deviceCookie(token), 'orang-lain@test.local'), false)
    assert.equal(isTrustedDevice(null, 'admin@test.local'), false)
    assert.equal(isTrustedDevice(deviceCookie(token), ''), false)
    assert.ok(!token.includes('admin'), 'token tidak memuat email mentah')
})

test('perangkat tepercaya: kedaluwarsa setelah 30 hari', () => {
    const token = signTrustedDevice('admin@test.local')
    mock.timers.tick(DEVICE_TRUST_MS - 1000)
    assert.equal(isTrustedDevice(deviceCookie(token), 'admin@test.local'), true)
    mock.timers.tick(2000)
    assert.equal(isTrustedDevice(deviceCookie(token), 'admin@test.local'), false)
})

test('perangkat tepercaya: token palsu, diubah, atau untuk keperluan lain ditolak', () => {
    const token = signTrustedDevice('admin@test.local')
    const [payload, sig] = token.split('.')
    assert.equal(isTrustedDevice(deviceCookie(`${payload}.${sig.slice(0, -2)}xx`), 'admin@test.local'), false)
    const forged = Buffer.from(JSON.stringify({ p: 'login-device', e: 'x', exp: Date.now() + 1e9 })).toString('base64url')
    assert.equal(isTrustedDevice(deviceCookie(`${forged}.${sig}`), 'admin@test.local'), false)
    // Token DAD atau cookie guard yang sah tidak bisa dipakai sebagai token perangkat.
    const dad = signToken({ p: 'dad', e: 'x', exp: Date.now() + 60_000 })
    assert.equal(isTrustedDevice(deviceCookie(dad), 'admin@test.local'), false)
})

test('cookie perangkat: httpOnly, strict, hanya dikirim ke /api/auth/login, 30 hari', () => {
    assert.equal(DEVICE_COOKIE_OPTIONS.httpOnly, true)
    assert.equal(DEVICE_COOKIE_OPTIONS.sameSite, 'strict')
    assert.equal(DEVICE_COOKIE_OPTIONS.path, '/api/auth/login')
    assert.equal(DEVICE_COOKIE_OPTIONS.maxAge, 30 * 24 * 60 * 60)
})

test('isCredentialRejection: 4xx dihitung; 429, 5xx, jaringan, dan tanpa status tidak', () => {
    assert.equal(isCredentialRejection({ status: 400, code: 'invalid_credentials' }), true)
    assert.equal(isCredentialRejection({ status: 403 }), true)
    assert.equal(isCredentialRejection({ status: 422 }), true)
    assert.equal(isCredentialRejection({ status: 429 }), false)
    assert.equal(isCredentialRejection({ status: 500 }), false)
    assert.equal(isCredentialRejection({ status: 503 }), false)
    assert.equal(isCredentialRejection({ status: 0 }), false)
    assert.equal(isCredentialRejection({}), false)
    assert.equal(isCredentialRejection(null), false)
})

// Aplikasi hanya dicapai lewat edge Vercel (bukan Cloudflare), yang menimpa x-forwarded-for kiriman klien.
// cf-connecting-ip dari klien tidak boleh dipercaya di sini.
test('getClientIp: entri pertama x-forwarded-for, cf-connecting-ip diabaikan', () => {
    const ip = h => getClientIp(new Request('https://contoh.test/api', { headers: h }))
    assert.equal(ip({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }), '203.0.113.7')
    assert.equal(ip({ 'x-forwarded-for': '203.0.113.7', 'cf-connecting-ip': '192.0.2.99' }), '203.0.113.7')
    assert.equal(ip({ 'cf-connecting-ip': '192.0.2.99' }), 'unknown')
    assert.equal(ip({ 'x-forwarded-for': ' , 10.0.0.1', 'x-real-ip': '203.0.113.8' }), '203.0.113.8')
    assert.equal(ip({ 'x-forwarded-for': '', 'x-real-ip': '  ' }), 'unknown')
    assert.equal(ip({}), 'unknown')
})
