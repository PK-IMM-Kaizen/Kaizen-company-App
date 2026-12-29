import test from 'node:test'
import assert from 'node:assert/strict'
import { planRenames, apply, rollback, cleanup } from '../scripts/dad-rename-objects.mjs'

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
    await assert.rejects(cleanup(io, entries), /belum memakai path baru/)
    assert.equal(io.files.size, 2, 'tidak ada yang dihapus')
    await apply(io, entries)
    assert.equal(await cleanup(io, entries), 2)
    assert.deepEqual([...io.files.keys()].sort(), entries.map(e => `${e.bucket}/${e.newPath}`).sort())
})
