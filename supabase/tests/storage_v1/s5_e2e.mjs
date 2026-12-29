// Uji S5 (scripts/dad-orphan-delete.mjs) ke Storage API dan PostgREST lokal. Dijalankan run.sh
// sesudah v1_e2e.mjs: di bucket sudah ada objek pendaftar (nama UUID) dan satu orphan.
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StorageClient } from '@supabase/storage-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { resolveTargets, backup, removeTargets, restore, supabaseIo } from '../../../scripts/dad-orphan-delete.mjs'

const [storageUrl, restUrl, secret] = process.argv.slice(2)
assert.match(storageUrl, /^http:\/\/127\.0\.0\.1:/); assert.match(restUrl, /^http:\/\/127\.0\.0\.1:/)
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role: 'service_role', iss: 'supabase', iat: 1, exp: 4102444800 })
const key = h + '.' + createHmac('sha256', secret).update(h).digest('base64url')
const headers = { apikey: key, Authorization: `Bearer ${key}` }
const sb = { storage: new StorageClient(storageUrl, headers), from: t => new PostgrestClient(restUrl, { headers }).from(t) }
const io = supabaseIo(sb)
const must = r => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data }
let pass = 0
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log(`PASS | ${name}`) })

const extra = { 'dad_payments/1700000000003-uji-admin.jpeg': Buffer.from('\xff\xd8\xff bukti uji', 'latin1'), 'dad_photos/1700000000003-uji-admin.jpg': Buffer.from('\xff\xd8\xff foto uji', 'latin1') }
for (const [p, bytes] of Object.entries(extra)) { const [b, n] = p.split('/'); must(await sb.storage.from(b).upload(n, bytes, { contentType: 'image/jpeg' })) }
const all = { dad_photos: await io.listBucket('dad_photos'), dad_payments: await io.listBucket('dad_payments') }
const refs = await io.referencedNames()
const orphans = Object.entries(all).flatMap(([b, os]) => os.filter(o => !refs[b].has(o.name)).map(o => ({ id: o.id, bucket: b, kelas: 'B-admin', size: o.size })))
const referenced = Object.entries(all).flatMap(([b, os]) => os.filter(o => refs[b].has(o.name)).map(o => ({ id: o.id, bucket: b, kelas: 'A', size: o.size })))
const manifest = { counts: { 'B-admin': orphans.length, A: referenced.length }, objects: [...orphans, ...referenced] }
const dir = mkdtempSync(join(tmpdir(), 'kaizen-s5-'))
const listAll = async () => (await io.listBucket('dad_photos')).length + (await io.listBucket('dad_payments')).length
const total = await listAll()

await ok('listBucket: 3 orphan, 4 objek pendaftar, ukuran terbaca', () => {
    assert.equal(orphans.length, 3); assert.equal(referenced.length, 4); assert.ok(orphans.every(o => o.size > 0))
})
await ok('kelas A ditolak', () => assert.rejects(resolveTargets(io, manifest, ['A', 'B-admin']), /kelas A/))
await ok('objek yang dirujuk pendaftar ditolak walau salah kelas di manifest', () =>
    assert.rejects(resolveTargets(io, { counts: { 'B-admin': 1 }, objects: [{ ...referenced[0], kelas: 'B-admin' }] }, ['B-admin']), /dirujuk pendaftar/))
await ok('ukuran berbeda dari manifest ditolak', () =>
    assert.rejects(resolveTargets(io, { counts: { 'B-admin': 1 }, objects: [{ ...orphans[0], size: 1 }] }, ['B-admin']), /berubah sejak manifest/))
await ok('counts manifest tidak cocok ditolak', () =>
    assert.rejects(resolveTargets(io, { ...manifest, counts: { 'B-admin': 9 } }, ['B-admin']), /tidak konsisten/))
const targets = await resolveTargets(io, manifest, ['B-admin'])
await ok('backup: 3 file + index, sha256 cocok', async () => {
    assert.equal(await backup(io, targets, dir), 3)
    assert.equal(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).length, 3)
})
await ok('delete ditolak bila backup rusak; tidak ada yang terhapus', async () => {
    const f = join(dir, `${targets[0].id}.bin`); const good = readFileSync(f)
    writeFileSync(f, 'rusak'); await assert.rejects(removeTargets(io, targets, dir), /rusak/); writeFileSync(f, good)
    assert.equal(await listAll(), total)
})
await ok('delete: 3 orphan terhapus, 4 objek pendaftar utuh', async () => {
    assert.equal(await removeTargets(io, targets, dir), 3)
    assert.equal(await listAll(), total - 3)
    const r = await io.referencedNames()
    for (const b of ['dad_photos', 'dad_payments']) for (const n of r[b]) assert.ok((await io.listBucket(b)).some(o => o.name === n))
})
await ok('restore: file kembali dengan nama dan isi sama', async () => {
    assert.equal(await restore(io, dir), 3)
    assert.equal(await listAll(), total)
    for (const t of targets) assert.equal(createHash('sha256').update(Buffer.from(await must(await sb.storage.from(t.bucket).download(t.name)).arrayBuffer())).digest('hex'),
        JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).find(e => e.id === t.id).sha256)
})
console.log(`TOTAL: ${pass} pass`)
