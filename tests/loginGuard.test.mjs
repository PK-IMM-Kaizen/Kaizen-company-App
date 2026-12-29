// Unit test login guard. Jalankan: npm test  (Node 24 menjalankan file .ts langsung).
import { test, mock, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
    MAX_LOGIN_ATTEMPTS,
    LOCKOUT_DURATION_MS,
    MAX_REQUESTS_PER_MINUTE,
    GUARD_COOKIE_NAME,
    GUARD_COOKIE_OPTIONS,
    checkIpBurstRateLimit,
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
