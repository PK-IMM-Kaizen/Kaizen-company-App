// Unit test pembentuk baris audit pengelolaan akun. Jalankan: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    ACCOUNT_AUDIT_ACTIONS,
    ACCOUNT_AUDIT_MODULE,
    buildAccountAuditRow,
    formatActivitySummary,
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

// --- Ringkasan aktivitas dashboard ---------------------------------------------------

const auditRow = (action, result = 'berhasil', targetEmail = 'user@example.com') =>
    buildAccountAuditRow({ ...base, action, result, targetId: TARGET, targetEmail, metadata: { role_lama: 'admin', role_baru: 'superadmin' } })

test('ringkasan: keenam aksi tampil sebagai "AKSI — EMAIL" tanpa JSON atau ID internal', () => {
    for (const action of ACCOUNT_AUDIT_ACTIONS) {
        const row = auditRow(action)
        const summary = formatActivitySummary({ ...row, id: 'x', created_at: '2026-12-30T00:00:00Z' })
        assert.equal(summary, `${action} — user@example.com`)
        for (const leak of [ACTOR.id, TARGET, REQ, '{', 'actor_id', 'request_id', 'metadata', 'role_lama']) {
            assert.ok(!summary.includes(leak), `${action}: "${leak}" tidak boleh tampil`)
        }
    }
})

test('ringkasan: hasil gagal dan ditolak diberi label agar tidak terbaca sukses', () => {
    assert.equal(formatActivitySummary(auditRow('Akun Dihapus', 'gagal')), 'Akun Dihapus — user@example.com (gagal)')
    assert.equal(formatActivitySummary(auditRow('Role Diubah', 'ditolak')), 'Role Diubah — user@example.com (ditolak)')
})

test('ringkasan: log akun tanpa email atau dengan details rusak tetap aman', () => {
    const noEmail = auditRow('Akun Dibuat', 'ditolak', null)
    assert.equal(formatActivitySummary(noEmail), 'Akun Dibuat — email tidak tersedia (ditolak)')
    const broken = { action: 'Akun Dihapus', target: 'user@example.com', module: 'Pengguna & Akses', details: '{"hasil":' }
    assert.equal(formatActivitySummary(broken), 'Akun Dihapus — user@example.com (hasil tidak diketahui)')
    const oddHasil = { ...broken, details: JSON.stringify({ hasil: 'toString' }) }
    assert.equal(formatActivitySummary(oddHasil), 'Akun Dihapus — user@example.com (hasil tidak diketahui)')
})

test('ringkasan: log lama tetap tampil seperti sebelumnya', () => {
    // Log login: details berupa teks.
    const login = { action: 'Login Berhasil', target: 'Dashboard Panel', module: 'Autentikasi', details: 'Pengurus berhasil masuk dashboard dengan role: admin (IP: 10.0.0.1)' }
    assert.equal(formatActivitySummary(login), login.details)
    // Log halaman dashboard: tanpa details, aksi + target.
    assert.equal(formatActivitySummary({ action: 'menambahkan', target: 'Berita Baru', type: 'news', details: null }), 'menambahkan Berita Baru')
    assert.equal(formatActivitySummary({ action: 'memperbarui', target: 'Pengaturan Web & Akses Halaman' }), 'memperbarui Pengaturan Web & Akses Halaman')
})

test('ringkasan: format tidak dikenal punya fallback aman tanpa JSON mentah', () => {
    // Aksi di luar kosakata dengan modul akun: diperlakukan sebagai log biasa, JSON tidak dirender.
    const fake = { action: 'Akun Disulap', target: 't@example.com', module: 'Pengguna & Akses', details: JSON.stringify({ request_id: REQ }) }
    assert.equal(formatActivitySummary(fake), 'Akun Disulap t@example.com')
    assert.equal(formatActivitySummary({ action: 'x', details: '[1,2]' }), 'x')
    assert.equal(formatActivitySummary({}), 'Aktivitas tanpa keterangan')
    assert.equal(formatActivitySummary({ action: 42, target: { a: 1 }, details: { hasil: 'berhasil' } }), 'Aktivitas tanpa keterangan')
})
