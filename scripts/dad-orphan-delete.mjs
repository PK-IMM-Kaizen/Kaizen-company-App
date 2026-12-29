// S5: hapus file DAD tanpa rujukan yang sudah disetujui, dengan verifikasi dan backup lebih dulu.
// Rencana dan keputusan: docs/security/DAD_ORPHAN_RECONCILIATION.md.
//
//   node scripts/dad-orphan-delete.mjs verify  --manifest <json> --classes B-admin,B-anon,C
//   node scripts/dad-orphan-delete.mjs backup  --manifest <json> --classes ... --dir <folder-di-luar-repo>
//   node scripts/dad-orphan-delete.mjs delete  --manifest <json> --classes ... --dir <folder-backup>
//   node scripts/dad-orphan-delete.mjs restore --dir <folder-backup>
//
// verify dan backup hanya membaca produksi. delete TIDAK bisa dibatalkan kecuali lewat restore
// dari backup. Folder backup memuat nama objek dan isi file (data pribadi): simpan di luar repo.
// Kelas A tidak pernah diizinkan. Butuh NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, relative, resolve as resolvePath, isAbsolute } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { storagePath } from '../src/lib/dadExport.ts'

const BUCKETS = ['dad_photos', 'dad_payments']
const sha256 = b => createHash('sha256').update(b).digest('hex')

// Cocokkan manifest (ID objek) dengan isi bucket sekarang. Gagal bila ada yang tidak persis sama.
export async function resolveTargets(io, manifest, classes) {
    if (!classes.length) throw new Error('kelas kosong')
    if (classes.includes('A')) throw new Error('kelas A tidak boleh dihapus')
    const wanted = manifest.objects.filter(o => classes.includes(o.kelas))
    const expected = classes.reduce((n, k) => n + (manifest.counts[k] ?? NaN), 0)
    if (wanted.length !== expected) throw new Error(`manifest tidak konsisten: ${wanted.length} objek, counts ${expected}`)
    const refs = await io.referencedNames()
    const byId = new Map()
    for (const b of BUCKETS) for (const o of await io.listBucket(b)) byId.set(o.id, { ...o, bucket: b })
    return wanted.map(w => {
        const o = byId.get(w.id)
        if (!o) throw new Error(`objek ${w.id} tidak ada`)
        if (o.bucket !== w.bucket || o.size !== w.size) throw new Error(`objek ${w.id} berubah sejak manifest`)
        if (refs[o.bucket].has(o.name)) throw new Error(`objek ${w.id} dirujuk pendaftar`)
        return { id: w.id, kelas: w.kelas, bucket: o.bucket, name: o.name, size: o.size, mime: o.mime }
    })
}

export async function backup(io, targets, dir) {
    mkdirSync(dir, { recursive: true })
    const index = []
    for (const t of targets) {
        const bytes = await io.download(t.bucket, t.name)
        if (bytes.length !== t.size) throw new Error(`ukuran unduhan ${t.id} berbeda`)
        writeFileSync(join(dir, `${t.id}.bin`), bytes)
        index.push({ ...t, sha256: sha256(bytes) })
    }
    writeFileSync(join(dir, 'index.json'), JSON.stringify(index, null, 1))
    return index.length
}

const readIndex = dir => JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))

export async function removeTargets(io, targets, dir) {
    const index = new Map(readIndex(dir).map(e => [e.id, e]))
    for (const t of targets) {
        const e = index.get(t.id)
        if (!e || e.name !== t.name || e.bucket !== t.bucket) throw new Error(`backup ${t.id} tidak ada`)
        const file = join(dir, `${t.id}.bin`)
        if (!existsSync(file) || sha256(readFileSync(file)) !== e.sha256) throw new Error(`backup ${t.id} rusak`)
    }
    const refsBefore = await io.referencedNames()
    for (const b of BUCKETS) {
        const names = targets.filter(t => t.bucket === b).map(t => t.name)
        for (let i = 0; i < names.length; i += 100) await io.remove(b, names.slice(i, i + 100))
    }
    const left = new Map()
    for (const b of BUCKETS) for (const o of await io.listBucket(b)) left.set(`${b}/${o.name}`, o)
    const still = targets.filter(t => left.has(`${t.bucket}/${t.name}`))
    if (still.length) throw new Error(`${still.length} objek belum terhapus`)
    for (const b of BUCKETS) for (const n of refsBefore[b]) {
        if (!left.has(`${b}/${n}`)) throw new Error(`file pendaftar hilang di ${b}`)
    }
    return targets.length
}

export async function restore(io, dir) {
    let n = 0
    for (const e of readIndex(dir)) {
        await io.upload(e.bucket, e.name, readFileSync(join(dir, `${e.id}.bin`)), e.mime)
        n++
    }
    return n
}

export function supabaseIo(sb) {
    const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }
    return {
        async listBucket(bucket) {
            const out = []
            for (let offset = 0; ; offset += 1000) {
                const page = must(await sb.storage.from(bucket).list('', { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }))
                for (const o of page) if (o.id) out.push({ id: o.id, name: o.name, size: o.metadata?.size, mime: o.metadata?.mimetype })
                if (page.length < 1000) return out
            }
        },
        async referencedNames() {
            const rows = must(await sb.from('dad_registrations').select('foto_url, bukti_pembayaran_path'))
            return {
                dad_photos: new Set(rows.map(r => storagePath('dad_photos', r.foto_url)).filter(Boolean)),
                dad_payments: new Set(rows.map(r => storagePath('dad_payments', r.bukti_pembayaran_path)).filter(Boolean)),
            }
        },
        async download(bucket, name) { return Buffer.from(await must(await sb.storage.from(bucket).download(name)).arrayBuffer()) },
        async remove(bucket, names) { must(await sb.storage.from(bucket).remove(names)) },
        async upload(bucket, name, bytes, mime) { must(await sb.storage.from(bucket).upload(name, bytes, { contentType: mime, upsert: false })) },
    }
}

const arg = k => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined)

async function main() {
    const mode = process.argv[2]
    const dir = arg('--dir') && resolvePath(arg('--dir'))
    const repo = fileURLToPath(new URL('..', import.meta.url))
    if (dir) { const rel = relative(repo, dir); if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error('folder backup harus di luar repo') }
    const needManifest = mode !== 'restore'
    if (!['verify', 'backup', 'delete', 'restore'].includes(mode) || (needManifest && (!arg('--manifest') || !arg('--classes')))
        || (mode !== 'verify' && !dir)) {
        console.error('pakai: node scripts/dad-orphan-delete.mjs <verify|backup|delete|restore> --manifest <json> --classes B-admin,B-anon,C [--dir <folder-di-luar-repo>]')
        process.exit(2)
    }
    const { createClient } = await import('@supabase/supabase-js')
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi')
    const io = supabaseIo(createClient(url, key, { auth: { persistSession: false } }))
    if (mode === 'restore') { console.log(`dipulihkan: ${await restore(io, dir)}`); return }
    const targets = await resolveTargets(io, JSON.parse(readFileSync(arg('--manifest'), 'utf8')), arg('--classes').split(','))
    const per = targets.reduce((m, t) => ({ ...m, [t.kelas]: (m[t.kelas] || 0) + 1 }), {})
    console.log(`terverifikasi: ${targets.length} objek ${JSON.stringify(per)}; tidak ada yang dirujuk pendaftar`)
    if (mode === 'backup') console.log(`backup: ${await backup(io, targets, dir)} file + index.json`)
    if (mode === 'delete') console.log(`dihapus: ${await removeTargets(io, targets, dir)}; semua file pendaftar masih ada`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(e => { console.error(`GAGAL: ${e.message}`); process.exit(1) })
}
