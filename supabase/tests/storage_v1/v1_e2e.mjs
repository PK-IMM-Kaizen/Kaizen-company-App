// Uji V1 end-to-end: skrip rename memakai storage-js dan postgrest-js asli ke Storage API dan
// PostgREST lokal (dijalankan oleh run.sh). Tidak pernah memakai URL atau key produksi.
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StorageClient } from '@supabase/storage-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { planRenames, verify, copyObjects, backupOld, apply, rollback, cleanup, restoreOld, supabaseIo } from '../../../scripts/dad-rename-objects.mjs'

const [storageUrl, restUrl, secret] = process.argv.slice(2)
assert.match(storageUrl, /^http:\/\/127\.0\.0\.1:/); assert.match(restUrl, /^http:\/\/127\.0\.0\.1:/)
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = p => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(p); return h + '.' + createHmac('sha256', secret).update(h).digest('base64url') }
const key = jwt({ role: 'service_role', iss: 'supabase', iat: 1, exp: 4102444800 })
const headers = { apikey: key, Authorization: `Bearer ${key}` }
const sb = { storage: new StorageClient(storageUrl, headers), from: t => new PostgrestClient(restUrl, { headers }).from(t) }
const io = supabaseIo(sb)
const must = r => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data }
let pass = 0
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log(`PASS | ${name}`) })

const PUB = 'https://ujybcnivohugkynjatut.supabase.co/storage/v1/object/public/dad_photos/'
const files = {
    'dad_photos/1700000000000-uji satu.JPG': Buffer.from('\xff\xd8\xff foto satu', 'latin1'),
    'dad_payments/1700000000000-uji-satu.pdf': Buffer.from('%PDF-1.4 bukti satu'),
    'dad_photos/1700000000001-uji-dua.png': Buffer.from('\x89PNG foto dua', 'latin1'),
    'dad_payments/1700000000001-uji-dua.jpeg': Buffer.from('\xff\xd8\xff bukti dua', 'latin1'),
    'dad_photos/1700000000002-orphan.jpg': Buffer.from('orphan'),
}
const mime = p => ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' })[p.split('.').pop().toLowerCase()]
for (const b of ['dad_photos', 'dad_payments']) must(await sb.storage.createBucket(b, { public: false }))
for (const [p, bytes] of Object.entries(files)) {
    const [b, ...rest] = p.split('/'); const name = rest.join('/')
    must(await sb.storage.from(b).upload(name, bytes, { contentType: mime(name) }))
}
must(await sb.from('dad_registrations').insert([
    { foto_url: PUB + '1700000000000-uji%20satu.JPG', bukti_pembayaran_path: '1700000000000-uji-satu.pdf' },
    { foto_url: PUB + '1700000000001-uji-dua.png', bukti_pembayaran_path: '1700000000001-uji-dua.jpeg' },
]))
const rows = () => sb.from('dad_registrations').select('id, foto_url, bukti_pembayaran_path').order('bukti_pembayaran_path').then(must)
const download = async (b, p) => Buffer.from(await must(await sb.storage.from(b).download(p)).arrayBuffer())
const list = async b => (must(await sb.storage.from(b).list('', { limit: 100 }))).map(o => o.name).sort()

const before = await rows()
let { entries } = planRenames(before)
await ok('plan: 4 entri (2 baris x 2 kolom), orphan tidak ikut', () => assert.equal(entries.length, 4))
await ok('info(): objek tidak ada -> null, bukan error', async () => assert.equal(await io.size('dad_photos', 'tidak-ada.jpg'), null))
await ok('info(): ukuran objek nyata', async () => assert.equal(await io.size('dad_photos', '1700000000000-uji satu.JPG'), files['dad_photos/1700000000000-uji satu.JPG'].length))

await ok('apply: 4/4', async () => assert.equal(await apply(io, entries), 4))
await ok('apply: kolom DB menunjuk path UUID', async () => {
    for (const r of await rows()) for (const v of [r.foto_url, r.bukti_pembayaran_path]) assert.match(v, /^[0-9a-f-]{36}\.(jpg|png|pdf|jpeg)$/)
})
await ok('apply: isi salinan identik byte-per-byte', async () => {
    for (const e of entries) assert.deepEqual(await download(e.bucket, e.newPath), files[`${e.bucket}/${e.oldPath}`])
})
await ok('apply: content-type ikut tersalin', async () => {
    for (const e of entries) assert.equal((await sb.storage.from(e.bucket).info(e.newPath)).data.contentType, mime(e.oldPath))
})
await ok('apply: objek lama masih ada (backup sampai cleanup)', async () => assert.equal((await list('dad_photos')).length, 5))
await ok('apply diulang: tidak menyalin ulang, tetap 4/4', async () => {
    assert.equal(await apply(io, entries), 4); assert.equal((await list('dad_photos')).length, 5)
})
await ok('copy ke nama yang sudah ada ditolak (tidak menimpa)', async () =>
    assert.rejects(io.copy('dad_photos', '1700000000002-orphan.jpg', entries[0].newPath)))

await ok('rollback: nilai DB kembali persis', async () => { assert.equal(await rollback(io, entries), 4); assert.deepEqual(await rows(), before) })
await ok('rollback: salinan baru terhapus, objek lama utuh', async () => {
    assert.deepEqual(await list('dad_photos'), ['1700000000000-uji satu.JPG', '1700000000001-uji-dua.png', '1700000000002-orphan.jpg'])
    assert.deepEqual(await download('dad_photos', '1700000000000-uji satu.JPG'), files['dad_photos/1700000000000-uji satu.JPG'])
})

;({ entries } = planRenames(await rows()))
const dir = mkdtempSync(join(tmpdir(), 'v1-e2e-'))
// Alur bertahap seperti produksi: verify -> copy -> backup -> apply(copy:false) -> cleanup -> restore -> rollback.
await ok('verify: 4 entri, DB nilai lama 4, objek lama 4, objek baru 0, tanpa kesalahan', async () => {
    const r = await verify(io, entries)
    assert.deepEqual({ ...r, errors: r.errors.length }, { entries: 4, dbOld: 4, dbNew: 0, oldPresent: 4, newPresent: 0, errors: 0 })
})
await ok('apply(copy:false) sebelum copy ditolak; DB tidak berubah', async () => {
    await assert.rejects(apply(io, entries, undefined, { copy: false }), /jalankan copy dulu/); assert.deepEqual(await rows(), before)
})
await ok('copy: 4/4 sha256 cocok; DB tidak berubah', async () => {
    assert.equal(await copyObjects(io, entries), 4); assert.deepEqual(await rows(), before)
})
await ok('cleanup tanpa backup ditolak, tidak ada yang terhapus', async () => {
    await assert.rejects(cleanup(io, entries, dir)); assert.equal((await list('dad_photos')).length, 5)
})
await ok('backup: 4 file dengan sha256', async () => assert.equal(await backupOld(io, entries, dir), 4))
await ok('apply(copy:false): 4/4 tanpa menyalin ulang', async () => {
    assert.equal(await apply(io, entries, undefined, { copy: false }), 4); assert.equal((await list('dad_photos')).length, 5)
})
await ok('cleanup: objek lama yang dirujuk terhapus; orphan tidak disentuh', async () => {
    assert.equal(await cleanup(io, entries, dir), 4)
    const photos = await list('dad_photos'); const pays = await list('dad_payments')
    assert.deepEqual(photos.filter(n => /^\d{13}-/.test(n)), ['1700000000002-orphan.jpg'])
    assert.equal(pays.filter(n => /^\d{13}-/.test(n)).length, 0)
    assert.equal(photos.length + pays.length, 5)
})
await ok('sesudah cleanup: file baru tetap terbaca', async () => {
    for (const e of entries) assert.deepEqual(await download(e.bucket, e.newPath), files[`${e.bucket}/${e.oldPath}`])
})
await ok('pasca-cleanup: rollback ditolak sebelum restore; DB tidak berubah', async () => {
    const now = await rows(); await assert.rejects(rollback(io, entries), /jalankan restore dulu/); assert.deepEqual(await rows(), now)
})
await ok('restore + rollback: DB, nama, isi, dan content-type kembali seperti awal', async () => {
    assert.equal(await restoreOld(io, entries, dir), 4)
    assert.equal(await rollback(io, entries), 4)
    assert.deepEqual(await rows(), before)
    assert.deepEqual(await list('dad_photos'), ['1700000000000-uji satu.JPG', '1700000000001-uji-dua.png', '1700000000002-orphan.jpg'])
    assert.deepEqual(await list('dad_payments'), ['1700000000000-uji-satu.pdf', '1700000000001-uji-dua.jpeg'])
    for (const e of entries) {
        assert.deepEqual(await download(e.bucket, e.oldPath), files[`${e.bucket}/${e.oldPath}`])
        assert.equal((await sb.storage.from(e.bucket).info(e.oldPath)).data.contentType, mime(e.oldPath))
    }
})
rmSync(dir, { recursive: true, force: true })
console.log(`TOTAL: ${pass} pass`)
