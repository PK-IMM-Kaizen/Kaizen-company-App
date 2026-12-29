// Regresi: log login lama (writeAuthLog di /api/auth/login) tidak berubah oleh audit akun Fase 1.
// Jalankan: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeSupabase, jsonRequest } from './helpers/fake-supabase.mjs'

process.env.LOGIN_GUARD_SECRET ||= 'test-only-login-guard-secret-0123456789abcdef'
const login = await import('../src/app/api/auth/login/route.ts')

const SUPER = { id: '11111111-1111-4111-8111-111111111111', email: 'super@test.local' }

function setup() {
    return createFakeSupabase({
        session: null,
        profiles: { [SUPER.id]: { role: 'superadmin' } },
        users: { [SUPER.id]: { email: SUPER.email } },
        passwords: { [SUPER.email]: 'KataSandiBenar123' },
    })
}
const req = (password, ip) =>
    jsonRequest('POST', '/api/auth/login', { email: SUPER.email, password }, { 'x-forwarded-for': ip, 'user-agent': 'node-test' })

test('login berhasil tetap menulis log Login Berhasil dengan format lama', async () => {
    const fake = setup()
    const res = await login.POST(req('KataSandiBenar123', '10.9.0.1'))
    assert.equal(res.status, 200)
    assert.equal(fake.logs.length, 1)
    const log = fake.logs[0]
    assert.equal(log.action, 'Login Berhasil')
    assert.equal(log.module, 'Autentikasi')
    assert.equal(log.target, 'Dashboard Panel')
    assert.equal(log.type, 'users')
    assert.equal(log.user_email, SUPER.email)
    assert.match(log.details, /^Pengurus berhasil masuk dashboard dengan role: superadmin/)
})

test('login gagal tetap menulis log Login Gagal tanpa kata sandi', async () => {
    const fake = setup()
    const res = await login.POST(req('SalahSekali999', '10.9.0.2'))
    assert.equal(res.status, 401)
    assert.equal(fake.logs.length, 1)
    assert.equal(fake.logs[0].action, 'Login Gagal')
    assert.equal(fake.logs[0].module, 'Autentikasi')
    assert.ok(!JSON.stringify(fake.logs).includes('SalahSekali999'))
})
