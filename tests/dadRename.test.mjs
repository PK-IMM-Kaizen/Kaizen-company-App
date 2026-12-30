import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { planRenames, verify, copyObjects, backupOld, apply, rollback, cleanup, restoreOld } from '../scripts/dad-rename-objects.mjs'

const LEGACY_URL = 'https://x.supabase.co/storage/v1/object/public/dad_photos/1700000000000-uji%20satu.JPG'
const rowsFixture = () => [
    { id: 'r1', foto_url: LEGACY_URL, bukti_pembayaran_path: '1700000000000-uji-satu.pdf' },
    { id: 'r2', foto_url: '11111111-1111-4111-8111-111111111111.jpg', bukti_pembayaran_path: '22222222-2222-4222-8222-222222222222.png' },
    { id: 'r3', foto_url: null, bukti_pembayaran_path: '' },
]

function fakeIo(rows) {
    const files = new Map([
        ['dad_photos/1700000000000-uji satu.JPG', 10],
        ['dad_payments/1700000000000-uji-satu.pdf', 20],
    ])
    const db = new Map(rows.map(r => [r.id, { ...r }]))
    const io = {
        files, db, failCopyAt: -1, copies: 0,
        async size(b, p) { return files.get(`${b}/${p}`) ?? null },
        async copy(b, from, to) {
            if (io.copies++ === io.failCopyAt) throw new Error('copy gagal')
            files.set(`${b}/${to}`, files.get(`${b}/${from}`))
        },
        async remove(b, paths) { for (const p of paths) files.delete(`${b}/${p}`) },
        async download(b, p) {
            if (!files.has(`${b}/${p}`)) throw new Error('not found')
            return { bytes: Buffer.alloc(files.get(`${b}/${p}`), p.startsWith('rusak') ? 1 : 7), type: 'image/jpeg' }
        },
        async upload(b, p, bytes) {
            if (files.has(`${b}/${p}`)) throw new Error('sudah ada')
            files.set(`${b}/${p}`, bytes.length)
        },
        async getColumn(id, c) { return db.get(id)[c] },
        async setColumn(id, c, v, expected) {
            const r = db.get(id)
            if (r[c] !== expected) return 0
            r[c] = v
            return 1
        },
    }
    return io
}

let n = 0
const uuid = () => `0000000${++n}-0000-4000-8000-000000000000`

test('plan: hanya nama lama; URL publik lama didekode; ekstensi huruf kecil', () => {
    n = 0
    const { entries, skipped } = planRenames(rowsFixture(), uuid)
    assert.equal(entries.length, 2)
    assert.equal(skipped, 2)
    assert.deepEqual(entries.map(e => [e.bucket, e.oldPath, e.newPath]), [
        ['dad_photos', '1700000000000-uji satu.JPG', '00000001-0000-4000-8000-000000000000.jpg'],
        ['dad_payments', '1700000000000-uji-satu.pdf', '00000002-0000-4000-8000-000000000000.pdf'],
    ])
    assert.equal(entries[0].oldValue, LEGACY_URL)
})

test('apply: copy, verifikasi, update path; objek lama tetap ada; aman diulang', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    assert.equal(await apply(io, entries), 2)
    assert.equal(io.db.get('r1').foto_url, entries[0].newPath)
    assert.equal(io.db.get('r1').bukti_pembayaran_path, entries[1].newPath)
    assert.equal(io.files.get(`dad_photos/${entries[0].newPath}`), 10)
    assert.ok(io.files.has('dad_photos/1700000000000-uji satu.JPG'), 'objek lama belum dihapus')
    assert.equal(await apply(io, entries), 2, 'resume tidak error dan tidak menyalin ulang')
    assert.equal(io.copies, 2)
})

test('apply: gagal di tengah -> berhenti; baris yang belum diproses tidak berubah', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    io.failCopyAt = 1
    const { entries } = planRenames(rowsFixture(), uuid)
    await assert.rejects(apply(io, entries), /copy gagal/)
    assert.equal(io.db.get('r1').foto_url, entries[0].newPath)
    assert.equal(io.db.get('r1').bukti_pembayaran_path, '1700000000000-uji-satu.pdf')
})

test('apply: ukuran salinan berbeda -> path tidak di-update', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const copy = io.copy
    io.copy = async (b, f, t) => { await copy(b, f, t); io.files.set(`${b}/${t}`, 1) }
    const { entries } = planRenames(rowsFixture(), uuid)
    await assert.rejects(apply(io, entries), /ukuran salinan berbeda/)
    assert.equal(io.db.get('r1').foto_url, LEGACY_URL)
})

test('apply: baris berubah sejak plan -> berhenti', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    io.db.get('r1').foto_url = 'lain.jpg'
    await assert.rejects(apply(io, entries), /berubah sejak plan/)
})

test('rollback: path lama kembali, salinan baru dihapus, objek lama utuh', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    await apply(io, entries)
    assert.equal(await rollback(io, entries), 2)
    assert.deepEqual(io.db.get('r1'), rowsFixture()[0])
    assert.equal(io.files.size, 2)
    assert.ok(io.files.has('dad_photos/1700000000000-uji satu.JPG'))
})

test('cleanup: menolak bila ada baris yang belum memakai path baru; lalu hapus objek lama', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    const dir = tmp()
    try {
        await backupOld(io, entries, dir)
        await assert.rejects(cleanup(io, entries, dir), /belum memakai path baru/)
        assert.equal(io.files.size, 2, 'tidak ada yang dihapus')
        await apply(io, entries)
        assert.equal(await cleanup(io, entries, dir), 2)
        assert.deepEqual([...io.files.keys()].sort(), entries.map(e => `${e.bucket}/${e.newPath}`).sort())
    } finally { rmSync(dir, { recursive: true, force: true }) }
})

const tmp = () => mkdtempSync(join(tmpdir(), 'v1-'))

test('verify: baca saja; menghitung status dan menandai nilai DB yang tidak cocok', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    const r = await verify(io, entries)
    assert.deepEqual({ ...r, errors: r.errors.length }, { entries: 2, dbOld: 2, dbNew: 0, oldPresent: 2, newPresent: 0, errors: 0 })
    io.db.get('r1').foto_url = 'lain.jpg'
    assert.equal((await verify(io, entries)).errors.length, 1)
    assert.equal(io.files.size, 2, 'verify tidak menulis')
})

test('copy: salin + sha256; DB tidak berubah; apply(copy:false) menolak sebelum copy', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    await assert.rejects(apply(io, entries, undefined, { copy: false }), /jalankan copy dulu/)
    assert.equal(io.db.get('r1').foto_url, LEGACY_URL)
    assert.equal(await copyObjects(io, entries), 2)
    assert.equal(io.db.get('r1').foto_url, LEGACY_URL, 'copy tidak menyentuh DB')
    assert.equal(await apply(io, entries, undefined, { copy: false }), 2)
    assert.equal(io.copies, 2, 'apply tidak menyalin ulang')
})

test('copy: isi salinan berbeda -> berhenti', async () => {
    n = 0
    const io = fakeIo(rowsFixture())
    const { entries } = planRenames(rowsFixture(), uuid)
    const dl = io.download
    io.download = async (b, p) => { const r = await dl(b, p); if (p === entries[0].newPath) r.bytes[0] = 9; return r }
    await assert.rejects(copyObjects(io, entries), /isi salinan berbeda/)
})

test('cleanup: wajib backup utuh; backup rusak -> tidak ada yang dihapus', async () => {
    n = 0
    const dir = tmp()
    try {
        const io = fakeIo(rowsFixture())
        const { entries } = planRenames(rowsFixture(), uuid)
        await copyObjects(io, entries)
        await apply(io, entries, undefined, { copy: false })
        await assert.rejects(cleanup(io, entries, dir), /ENOENT|tidak ada/)
        assert.equal(await backupOld(io, entries, dir), 2)
        const f = readdirSync(dir).find(x => x.endsWith('.bin'))
        writeFileSync(join(dir, f), 'rusak')
        await assert.rejects(cleanup(io, entries, dir), /rusak/)
        assert.equal(io.files.size, 4, 'tidak ada yang dihapus')
    } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('pasca-cleanup: rollback menolak sampai restore; restore + rollback = kondisi awal', async () => {
    n = 0
    const dir = tmp()
    try {
        const io = fakeIo(rowsFixture())
        const { entries } = planRenames(rowsFixture(), uuid)
        await copyObjects(io, entries)
        await backupOld(io, entries, dir)
        await apply(io, entries, undefined, { copy: false })
        assert.equal(await cleanup(io, entries, dir), 2)
        await assert.rejects(rollback(io, entries), /jalankan restore dulu/)
        assert.equal(io.db.get('r1').foto_url, entries[0].newPath, 'rollback yang ditolak tidak mengubah DB')
        assert.equal(await restoreOld(io, entries, dir), 2)
        assert.equal(await rollback(io, entries), 2)
        assert.deepEqual(io.db.get('r1'), rowsFixture()[0])
        assert.deepEqual([...io.files.entries()].sort(), [['dad_payments/1700000000000-uji-satu.pdf', 20], ['dad_photos/1700000000000-uji satu.JPG', 10]])
    } finally { rmSync(dir, { recursive: true, force: true }) }
})
