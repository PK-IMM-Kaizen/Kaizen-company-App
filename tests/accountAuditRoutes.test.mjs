// Route test audit pengelolaan akun: memanggil Route Handler asli dengan Supabase fake in-memory.
// Jalankan: npm test
import { test, mock, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeSupabase, jsonRequest } from './helpers/fake-supabase.mjs'

const users = await import('../src/app/api/users/route.ts')
const status = await import('../src/app/api/users/status/route.ts')

const SUPER = { id: '11111111-1111-4111-8111-111111111111', email: 'super@test.local' }
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', email: 'admin@test.local' }
const WARNING = 'Tindakan berhasil, tetapi log audit gagal ditulis.'
const PASSWORD = 'RahasiaSekali123'

function setup(extra = {}) {
    return createFakeSupabase({
        session: SUPER,
        profiles: { [SUPER.id]: { role: 'superadmin' }, [ADMIN.id]: { role: 'admin' } },
        users: { [SUPER.id]: { email: SUPER.email }, [ADMIN.id]: { email: ADMIN.email } },
        ...extra,
    })
}

const details = log => JSON.parse(log.details)
const authCalls = (fake, fn) => fake.calls.filter(c => c.kind === 'auth' && c.fn === fn)
function assertNoSecret(fake) {
    const dump = JSON.stringify(fake.logs)
    assert.ok(!dump.includes(PASSWORD), 'kata sandi tidak boleh masuk log')
    assert.ok(!/password|token|cookie/i.test(dump), 'tidak ada kunci rahasia di log')
}
function assertAccountLog(log, { action, result, target }) {
    assert.equal(log.action, action)
    assert.equal(log.type, 'users')
    assert.equal(log.module, 'Pengguna & Akses')
    assert.equal(log.admin_name, SUPER.email)
    assert.equal(log.user_email, SUPER.email)
    assert.equal(log.target, target)
    const d = details(log)
    assert.equal(d.hasil, result)
    assert.equal(d.actor_id, SUPER.id)
    assert.match(d.request_id, /^[0-9a-f-]{36}$/)
    return d
}

afterEach(() => mock.restoreAll())

// --- POST /api/users ---------------------------------------------------------------

test('POST: pembuatan akun menghasilkan tepat satu log, aktor dari sesi bukan dari body', async () => {
    const fake = setup()
    const res = await users.POST(jsonRequest('POST', '/api/users', {
        email: 'Baru@Test.Local', password: PASSWORD, role: 'admin',
        // Upaya memalsukan aktor lewat body: harus diabaikan.
        admin_name: 'Penyusup', user_email: 'penyusup@evil.test', actor: { id: ADMIN.id }, actor_id: ADMIN.id,
    }))
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.warning, undefined)

    assert.equal(fake.logs.length, 1)
    const d = assertAccountLog(fake.logs[0], { action: 'Akun Dibuat', result: 'berhasil', target: 'baru@test.local' })
    assert.match(d.target_id, /^aaaaaaaa-/)
    assert.deepEqual(d.metadata, { role: 'admin' })
    assertNoSecret(fake)
})

test('POST: validasi gagal dicatat sebagai ditolak tanpa membuat akun', async () => {
    const fake = setup()
    const res = await users.POST(jsonRequest('POST', '/api/users', { email: 'baru@test.local', password: 'pendek', role: 'admin' }))
    assert.equal(res.status, 400)
    assert.equal(authCalls(fake, 'createUser').length, 0)
    assert.equal(fake.logs.length, 1)
    const d = assertAccountLog(fake.logs[0], { action: 'Akun Dibuat', result: 'ditolak', target: 'baru@test.local' })
    assert.deepEqual(d.metadata, { kode_galat: 'kata_sandi_tidak_valid' })
    assertNoSecret(fake)
})

test('POST: body rusak ditolak dan dicatat tanpa isi body', async () => {
    const fake = setup()
    const res = await users.POST(jsonRequest('POST', '/api/users', '{"email": "x", "password": "' + PASSWORD))
    assert.equal(res.status, 400)
    assert.equal(fake.logs.length, 1)
    assert.deepEqual(assertAccountLog(fake.logs[0], { action: 'Akun Dibuat', result: 'ditolak', target: null }).metadata, { kode_galat: 'format_tidak_valid' })
    assertNoSecret(fake)
})

test('POST: kegagalan Auth dicatat gagal tanpa pesan galat mentah', async () => {
    const fake = setup()
    fake.fail.createUser = true
    mock.method(console, 'error', () => {})
    const res = await users.POST(jsonRequest('POST', '/api/users', { email: 'baru@test.local', password: PASSWORD, role: 'admin' }))
    assert.equal(res.status, 400)
    assert.equal(fake.logs.length, 1)
    const d = assertAccountLog(fake.logs[0], { action: 'Akun Dibuat', result: 'gagal', target: 'baru@test.local' })
    assert.deepEqual(d.metadata, { role: 'admin', kode_galat: 'auth_gagal' })
    assert.ok(!JSON.stringify(fake.logs).includes('already registered'))
})

test('POST: role gagal disimpan -> rollback dan satu log gagal', async () => {
    const fake = setup()
    fake.fail.profileUpsert = true
    mock.method(console, 'error', () => {})
    const res = await users.POST(jsonRequest('POST', '/api/users', { email: 'baru@test.local', password: PASSWORD, role: 'admin' }))
    assert.equal(res.status, 500)
    assert.equal(authCalls(fake, 'deleteUser').length, 1)
    assert.equal(fake.logs.length, 1)
    const d = assertAccountLog(fake.logs[0], { action: 'Akun Dibuat', result: 'gagal', target: 'baru@test.local' })
    assert.deepEqual(d.metadata, { role: 'admin', kode_galat: 'role_gagal_disimpan', rollback_berhasil: true })
})

// --- PATCH /api/users --------------------------------------------------------------

test('PATCH: perubahan role menghasilkan satu log dengan role lama dan baru', async () => {
    const fake = setup()
    const res = await users.PATCH(jsonRequest('PATCH', '/api/users', { id: ADMIN.id, email: 'diabaikan@test.local', role: 'superadmin' }))
    assert.equal(res.status, 200)
    assert.equal(fake.profiles[ADMIN.id].role, 'superadmin')
    assert.equal(fake.logs.length, 1)
    const d = assertAccountLog(fake.logs[0], { action: 'Role Diubah', result: 'berhasil', target: ADMIN.email })
    assert.equal(d.target_id, ADMIN.id)
    assert.deepEqual(d.metadata, { role_lama: 'admin', role_baru: 'superadmin' })
})

test('PATCH: role yang sama (form edit tanpa perubahan) tidak dicatat', async () => {
    const fake = setup()
    const res = await users.PATCH(jsonRequest('PATCH', '/api/users', { id: ADMIN.id, role: 'admin' }))
    assert.equal(res.status, 200)
    assert.equal(fake.logs.length, 0)
})

test('PATCH: ganti kata sandi menghasilkan satu log tanpa informasi kata sandi', async () => {
    const fake = setup()
    const res = await users.PATCH(jsonRequest('PATCH', '/api/users', { id: ADMIN.id, password: PASSWORD }))
    assert.equal(res.status, 200)
    assert.deepEqual(authCalls(fake, 'updateUserById')[0].keys, ['password'])
    assert.equal(fake.logs.length, 1)
    const d = assertAccountLog(fake.logs[0], { action: 'Kata Sandi Diganti', result: 'berhasil', target: ADMIN.email })
    assert.deepEqual(d.metadata, { kata_sandi_diubah: true })
    assertNoSecret(fake)
})

test('PATCH: kata sandi dan role sekaligus -> dua tindakan, masing-masing satu log', async () => {
    const fake = setup()
    const res = await users.PATCH(jsonRequest('PATCH', '/api/users', { id: ADMIN.id, role: 'superadmin', password: PASSWORD }))
    assert.equal(res.status, 200)
    assert.deepEqual(fake.logs.map(l => l.action), ['Kata Sandi Diganti', 'Role Diubah'])
    assertNoSecret(fake)
})

test('PATCH: menurunkan role sendiri ditolak dan dicatat', async () => {
    const fake = setup()
    const res = await users.PATCH(jsonRequest('PATCH', '/api/users', { id: SUPER.id, role: 'admin' }))
    assert.equal(res.status, 400)
    assert.equal(fake.profiles[SUPER.id].role, 'superadmin')
    assert.equal(fake.logs.length, 1)
    assert.deepEqual(assertAccountLog(fake.logs[0], { action: 'Role Diubah', result: 'ditolak', target: null }).metadata, { kode_galat: 'akun_sendiri' })
})

test('PATCH: profil tidak ditemukan -> 404 dan log gagal', async () => {
    const ghost = '44444444-4444-4444-8444-444444444444'
    const fake = setup()
    const res = await users.PATCH(jsonRequest('PATCH', '/api/users', { id: ghost, role: 'superadmin' }))
    assert.equal(res.status, 404)
    assert.equal(fake.logs.length, 1)
    assert.deepEqual(assertAccountLog(fake.logs[0], { action: 'Role Diubah', result: 'gagal', target: null }).metadata, { role_baru: 'superadmin', kode_galat: 'profil_tidak_ditemukan' })
})

// --- PATCH /api/users/status -------------------------------------------------------

test('status: deaktivasi menghasilkan log Akun Dinonaktifkan', async () => {
    const fake = setup()
    const res = await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: ADMIN.id, is_active: false }))
    assert.equal(res.status, 200)
    assert.equal(fake.logs.length, 1)
    assert.equal(assertAccountLog(fake.logs[0], { action: 'Akun Dinonaktifkan', result: 'berhasil', target: ADMIN.email }).target_id, ADMIN.id)
})

test('status: aktivasi menghasilkan log Akun Diaktifkan', async () => {
    const fake = setup()
    const res = await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: ADMIN.id, is_active: true }))
    assert.equal(res.status, 200)
    assert.equal(fake.logs.length, 1)
    assertAccountLog(fake.logs[0], { action: 'Akun Diaktifkan', result: 'berhasil', target: ADMIN.email })
})

test('status: menonaktifkan akun sendiri ditolak dan dicatat; status tidak valid tidak dicatat', async () => {
    const fake = setup()
    const self = await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: SUPER.id, is_active: false }))
    assert.equal(self.status, 400)
    assert.equal(authCalls(fake, 'updateUserById').length, 0)
    assert.equal(fake.logs.length, 1)
    assertAccountLog(fake.logs[0], { action: 'Akun Dinonaktifkan', result: 'ditolak', target: SUPER.email })

    const bad = await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: ADMIN.id, is_active: 'ya' }))
    assert.equal(bad.status, 400)
    assert.equal(fake.logs.length, 1)
})

test('status: kegagalan ban dicatat gagal', async () => {
    const fake = setup()
    fake.fail.updateUserById = true
    mock.method(console, 'error', () => {})
    const res = await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: ADMIN.id, is_active: false }))
    assert.equal(res.status, 400)
    assert.equal(fake.logs.length, 1)
    assertAccountLog(fake.logs[0], { action: 'Akun Dinonaktifkan', result: 'gagal', target: ADMIN.email })
})

// --- DELETE /api/users -------------------------------------------------------------

test('DELETE: log memuat email target yang dibaca sebelum penghapusan', async () => {
    const fake = setup()
    const res = await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`))
    assert.equal(res.status, 200)
    assert.equal(fake.users[ADMIN.id], undefined, 'akun benar-benar terhapus')
    const order = fake.calls.filter(c => c.kind === 'auth').map(c => c.fn)
    assert.ok(order.indexOf('getUserById') < order.indexOf('deleteUser'), 'email dibaca sebelum hapus')
    assert.equal(fake.logs.length, 1)
    assert.equal(assertAccountLog(fake.logs[0], { action: 'Akun Dihapus', result: 'berhasil', target: ADMIN.email }).target_id, ADMIN.id)
})

test('DELETE: kegagalan hapus dicatat gagal, akun tetap ada', async () => {
    const fake = setup()
    fake.fail.deleteUser = true
    mock.method(console, 'error', () => {})
    const res = await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`))
    assert.equal(res.status, 400)
    assert.ok(fake.users[ADMIN.id])
    assert.equal(fake.logs.length, 1)
    assertAccountLog(fake.logs[0], { action: 'Akun Dihapus', result: 'gagal', target: ADMIN.email })
})

test('DELETE: menghapus akun sendiri ditolak dan dicatat', async () => {
    const fake = setup()
    const res = await users.DELETE(jsonRequest('DELETE', `/api/users?id=${SUPER.id}`))
    assert.equal(res.status, 400)
    assert.equal(authCalls(fake, 'deleteUser').length, 0)
    assert.equal(fake.logs.length, 1)
    assertAccountLog(fake.logs[0], { action: 'Akun Dihapus', result: 'ditolak', target: SUPER.email })
})

// --- Kegagalan log dan otorisasi -----------------------------------------------------

test('log gagal ditulis: tindakan tetap berhasil, ada peringatan dan request id di console.error', async () => {
    const fake = setup()
    fake.fail.audit = true
    const errors = []
    mock.method(console, 'error', (...args) => errors.push(args.join(' ')))
    const res = await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`))
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.warning, WARNING)
    assert.match(body.request_id, /^[0-9a-f-]{36}$/)
    assert.equal(fake.users[ADMIN.id], undefined, 'penghapusan tidak dibatalkan')
    assert.equal(errors.length, 1)
    assert.ok(errors[0].includes(body.request_id))
    assert.ok(errors[0].includes('Akun Dihapus'))
})

test('log gagal ditulis pada aktivasi: respons tetap sukses dengan peringatan', async () => {
    const fake = setup()
    fake.fail.audit = true
    mock.method(console, 'error', () => {})
    const res = await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: ADMIN.id, is_active: true }))
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.is_active, true)
    assert.equal(body.warning, WARNING)
})

test('tanpa sesi atau bukan superadmin: ditolak sebelum tindakan, tidak ada log', async () => {
    const anon = setup({ session: null })
    assert.equal((await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`))).status, 401)
    assert.equal(anon.logs.length, 0)

    const admin = setup({ session: ADMIN })
    assert.equal((await users.POST(jsonRequest('POST', '/api/users', { email: 'x@test.local', password: PASSWORD }))).status, 403)
    assert.equal((await status.PATCH(jsonRequest('PATCH', '/api/users/status', { id: SUPER.id, is_active: false }))).status, 403)
    assert.equal(admin.logs.length, 0)
    assert.equal(authCalls(admin, 'createUser').length, 0)
})

test('permintaan lintas situs ditolak sebelum tindakan, tidak ada log', async () => {
    const fake = setup()
    const res = await users.DELETE(jsonRequest('DELETE', `/api/users?id=${ADMIN.id}`, undefined, { origin: 'https://evil.test' }))
    assert.equal(res.status, 403)
    assert.ok(fake.users[ADMIN.id])
    assert.equal(fake.logs.length, 0)
})
