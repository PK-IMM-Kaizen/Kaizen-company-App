// Unit test pembentuk baris audit pengelolaan akun. Jalankan: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    ACCOUNT_AUDIT_ACTIONS,
    ACCOUNT_AUDIT_MODULE,
    buildAccountAuditRow,
    pickAuditMetadata,
} from '../src/lib/accountAudit.ts'

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', email: 'Super@Test.Local' }
const TARGET = '22222222-2222-4222-8222-222222222222'
const REQ = '33333333-3333-4333-8333-333333333333'
const base = { action: 'Akun Dibuat', result: 'berhasil', actor: ACTOR, requestId: REQ }

test('kosakata aksi tetap, persis enam', () => {
    assert.deepEqual([...ACCOUNT_AUDIT_ACTIONS], [
        'Akun Dibuat', 'Role Diubah', 'Kata Sandi Diganti', 'Akun Dinonaktifkan', 'Akun Diaktifkan', 'Akun Dihapus',
    ])
})

test('aksi di luar allowlist ditolak', () => {
    assert.throws(() => buildAccountAuditRow({ ...base, action: 'Login Berhasil' }), /action tidak dikenal/)
    assert.throws(() => buildAccountAuditRow({ ...base, action: 'akun dibuat' }), /action tidak dikenal/)
})

test('result, actor, dan requestId harus valid', () => {
    assert.throws(() => buildAccountAuditRow({ ...base, result: 'ok' }), /result/)
    assert.throws(() => buildAccountAuditRow({ ...base, actor: { id: 'bukan-uuid' } }), /actor/)
    assert.throws(() => buildAccountAuditRow({ ...base, actor: undefined }), /actor/)
    assert.throws(() => buildAccountAuditRow({ ...base, requestId: 'x' }), /requestId/)
})

test('metadata di luar allowlist dan nilai tidak valid dibuang', () => {
    const safe = pickAuditMetadata({
        role: 'admin',
        role_lama: 'admin',
        role_baru: 'Super Admin', // bukan nilai role yang valid
        kata_sandi_diubah: true,
        password: 'rahasia123',
        token: 'abc',
        kode_galat: 'Invalid login credentials', // pesan mentah ditolak
        rollback_berhasil: 'ya',
        __proto__: { kode_galat: 'warisan' },
    })
    assert.deepEqual(safe, { role: 'admin', role_lama: 'admin', kata_sandi_diubah: true })
    assert.deepEqual(pickAuditMetadata(undefined), {})
    assert.deepEqual(pickAuditMetadata({ kata_sandi_diubah: 'rahasia123' }), {})
})

test('baris memakai kolom system_logs yang ada dan details JSON aman', () => {
    const row = buildAccountAuditRow({
        ...base,
        action: 'Kata Sandi Diganti',
        targetId: TARGET,
        targetEmail: ' Target@Test.Local ',
        metadata: { kata_sandi_diubah: true, password: 'rahasia123' },
    })
    assert.deepEqual(Object.keys(row).sort(), ['action', 'admin_name', 'details', 'module', 'target', 'type', 'user_email'])
    assert.equal(row.type, 'users')
    assert.equal(row.module, ACCOUNT_AUDIT_MODULE)
    assert.equal(row.module, 'Pengguna & Akses')
    assert.equal(row.admin_name, 'super@test.local')
    assert.equal(row.user_email, 'super@test.local')
    assert.equal(row.target, 'target@test.local')
    assert.deepEqual(JSON.parse(row.details), {
        hasil: 'berhasil',
        actor_id: ACTOR.id,
        target_id: TARGET,
        request_id: REQ,
        metadata: { kata_sandi_diubah: true },
    })
    assert.ok(!JSON.stringify(row).includes('rahasia123'))
})

test('target id bukan UUID dan email tidak valid disimpan sebagai null', () => {
    const row = buildAccountAuditRow({ ...base, targetId: "1' or '1'='1", targetEmail: 'bukan email' })
    assert.equal(row.target, null)
    assert.equal(JSON.parse(row.details).target_id, null)
})

test('aktor tanpa email tercatat Unknown, id tetap dari sesi', () => {
    const row = buildAccountAuditRow({ ...base, actor: { id: ACTOR.id, email: null } })
    assert.equal(row.admin_name, 'Unknown')
    assert.equal(JSON.parse(row.details).actor_id, ACTOR.id)
})
