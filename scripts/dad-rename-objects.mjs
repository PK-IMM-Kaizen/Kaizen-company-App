// V1: ganti nama objek DAD lama (`<timestamp>-<nama>.<ext>`) menjadi `<uuid>.<ext>`, tanpa
// kehilangan file atau rujukan. Rencana dan langkah: docs/security/DAD_STORAGE_RENAME_V1.md.
//
//   node scripts/dad-rename-objects.mjs plan     --map <file>              baca saja; tulis mapping baru
//   node scripts/dad-rename-objects.mjs verify   --map <file>              baca saja; cocokkan mapping dengan DB dan Storage
//   node scripts/dad-rename-objects.mjs copy     --map <file>              salin ke nama baru, cocokkan sha256; DB tidak disentuh
//   node scripts/dad-rename-objects.mjs backup   --map <file> --dir <dir>  unduh objek lama + sha256 (baca saja dari produksi)
//   node scripts/dad-rename-objects.mjs apply    --map <file>              update path di DB; menolak bila salinan belum ada
//   node scripts/dad-rename-objects.mjs rollback --map <file>              kembalikan path lama, hapus salinan baru
//   node scripts/dad-rename-objects.mjs cleanup  --map <file> --dir <dir>  hapus objek lama; wajib backup cocok (TIDAK bisa dibatalkan)
//   node scripts/dad-rename-objects.mjs restore  --map <file> --dir <dir>  unggah ulang objek lama dari backup (sebelum rollback pasca-cleanup)
//
// Butuh NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di environment.
// File mapping memuat nama objek lama (berisi nama pendaftar): simpan di luar repo dan hapus
// setelah cleanup. Selain plan, setiap langkah menulis ke produksi dan butuh persetujuan.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { storagePath } from '../src/lib/dadExport.ts'

const UUID_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/
const sha256 = b => createHash('sha256').update(b).digest('hex')
const backupFile = (dir, e) => join(dir, `${e.id}-${e.column}.bin`)
const COLUMNS = [
    { column: 'foto_url', bucket: 'dad_photos' },
    { column: 'bukti_pembayaran_path', bucket: 'dad_payments' },
]

// Satu entri per (baris, kolom) yang masih memakai nama lama. Nama yang sudah UUID dilewati.
export function planRenames(rows, uuid = randomUUID) {
    const entries = []
    let skipped = 0
    for (const row of rows) {
        for (const { column, bucket } of COLUMNS) {
            const oldValue = row[column]
            const oldPath = storagePath(bucket, oldValue)
            if (!oldPath || UUID_NAME.test(oldPath)) { if (oldValue) skipped++; continue }
            const ext = (oldPath.match(/\.([A-Za-z0-9]+)$/)?.[1] || 'bin').toLowerCase()
            entries.push({ id: row.id, column, bucket, oldValue, oldPath, newPath: `${uuid()}.${ext}` })
        }
    }
    return { entries, skipped }
}

// Baca saja. Hitung status tiap entri; kesalahan = mapping tidak bisa dipakai apa adanya.
export async function verify(io, entries) {
    const r = { entries: entries.length, dbOld: 0, dbNew: 0, oldPresent: 0, newPresent: 0, errors: [] }
    for (const e of entries) {
        const v = await io.getColumn(e.id, e.column)
        if (v === e.oldValue) r.dbOld++
        else if (v === e.newPath) r.dbNew++
        else r.errors.push(`nilai ${e.column} baris ${e.id} tidak cocok dengan mapping`)
        if ((await io.size(e.bucket, e.oldPath)) != null) r.oldPresent++
        else if (v !== e.newPath) r.errors.push(`objek lama baris ${e.id} (${e.column}) tidak ada`)
        if ((await io.size(e.bucket, e.newPath)) != null) r.newPresent++
    }
    return r
}

// Tahap 1: salin ke nama baru dan cocokkan isinya byte-per-byte (sha256). DB tidak disentuh.
export async function copyObjects(io, entries, log = () => {}) {
    let done = 0
    for (const e of entries) {
        if ((await io.size(e.bucket, e.oldPath)) == null) throw new Error(`objek lama tidak ada (${e.bucket}, baris ${e.id})`)
        if ((await io.size(e.bucket, e.newPath)) == null) await io.copy(e.bucket, e.oldPath, e.newPath)
        const [a, b] = [await io.download(e.bucket, e.oldPath), await io.download(e.bucket, e.newPath)]
        if (sha256(a.bytes) !== sha256(b.bytes)) throw new Error(`isi salinan berbeda (${e.bucket}, baris ${e.id})`)
        log(++done, entries.length)
    }
    return done
}

// Unduh objek lama ke dir (di luar repo) dengan sha256, sebagai syarat cleanup dan sumber restore.
export async function backupOld(io, entries, dir) {
    mkdirSync(dir, { recursive: true })
    const index = []
    for (const e of entries) {
        const { bytes, type } = await io.download(e.bucket, e.oldPath)
        if (bytes.length !== (await io.size(e.bucket, e.oldPath))) throw new Error(`ukuran unduhan baris ${e.id} berbeda`)
        writeFileSync(backupFile(dir, e), bytes)
        index.push({ id: e.id, column: e.column, bucket: e.bucket, oldPath: e.oldPath, size: bytes.length, type, sha256: sha256(bytes) })
    }
    writeFileSync(join(dir, 'index.json'), JSON.stringify(index, null, 1))
    return index.length
}

function readBackup(dir, entries) {
    const index = new Map(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).map(b => [`${b.id}/${b.column}`, b]))
    return entries.map(e => {
        const b = index.get(`${e.id}/${e.column}`)
        if (!b || b.oldPath !== e.oldPath || b.bucket !== e.bucket) throw new Error(`backup baris ${e.id} (${e.column}) tidak ada`)
        if (!existsSync(backupFile(dir, e)) || sha256(readFileSync(backupFile(dir, e))) !== b.sha256) throw new Error(`backup baris ${e.id} rusak`)
        return b
    })
}

// io: { size(bucket, path) -> number|null, copy(bucket, from, to), setColumn(id, column, value, expected) -> rows,
//       remove(bucket, paths) }. Berhenti pada kesalahan pertama; baris yang belum di-update tetap utuh.
// copy:false (mode CLI apply) = tahap 2 saja: menolak bila salinan belum dibuat oleh tahap copy.
export async function apply(io, entries, log = () => {}, { copy = true } = {}) {
    let done = 0
    for (const e of entries) {
        const oldSize = await io.size(e.bucket, e.oldPath)
        if (oldSize == null) throw new Error(`objek lama tidak ada (${e.bucket}, baris ${e.id})`)
        if ((await io.size(e.bucket, e.newPath)) == null) {
            if (!copy) throw new Error(`salinan baris ${e.id} belum ada; jalankan copy dulu`)
            await io.copy(e.bucket, e.oldPath, e.newPath)
        }
        const newSize = await io.size(e.bucket, e.newPath)
        if (newSize !== oldSize) throw new Error(`ukuran salinan berbeda (${e.bucket}, baris ${e.id})`)
        const n = await io.setColumn(e.id, e.column, e.newPath, e.oldValue)
        if (n !== 1 && n !== 0) throw new Error(`update ${n} baris untuk ${e.id}`)
        if (n === 0 && (await io.getColumn(e.id, e.column)) !== e.newPath) {
            throw new Error(`nilai ${e.column} baris ${e.id} berubah sejak plan; jalankan plan ulang`)
        }
        log(++done, entries.length)
    }
    return done
}

export async function rollback(io, entries) {
    for (const e of entries) {
        if ((await io.size(e.bucket, e.oldPath)) == null) throw new Error(`objek lama baris ${e.id} tidak ada; jalankan restore dulu`)
    }
    let restored = 0
    for (const e of entries) {
        restored += await io.setColumn(e.id, e.column, e.oldValue, e.newPath)
        if ((await io.getColumn(e.id, e.column)) !== e.oldValue) throw new Error(`baris ${e.id} tidak kembali ke nilai lama`)
        if ((await io.size(e.bucket, e.newPath)) != null) await io.remove(e.bucket, [e.newPath])
    }
    return restored
}

// Hapus objek lama hanya bila baris sudah menunjuk ke objek baru, dan isi objek baru sama dengan backup yang utuh.
export async function cleanup(io, entries, dir) {
    const backups = readBackup(dir, entries)
    const ready = []
    for (const [i, e] of entries.entries()) {
        if ((await io.getColumn(e.id, e.column)) !== e.newPath) throw new Error(`baris ${e.id} belum memakai path baru`)
        if ((await io.size(e.bucket, e.newPath)) == null) throw new Error(`objek baru baris ${e.id} tidak ada`)
        if (sha256((await io.download(e.bucket, e.newPath)).bytes) !== backups[i].sha256) throw new Error(`objek baru baris ${e.id} tidak sama dengan backup`)
        ready.push(e)
    }
    for (const bucket of new Set(ready.map(e => e.bucket))) {
        const paths = ready.filter(e => e.bucket === bucket && e.oldPath !== e.newPath).map(e => e.oldPath)
        for (let i = 0; i < paths.length; i += 100) await io.remove(bucket, paths.slice(i, i + 100))
    }
    return ready.length
}

// Pasca-cleanup: unggah ulang objek lama (nama dan isi asli) dari backup. Objek yang masih ada dilewati.
export async function restoreOld(io, entries, dir) {
    let n = 0
    for (const [i, b] of readBackup(dir, entries).entries()) {
        const e = entries[i]
        if ((await io.size(e.bucket, e.oldPath)) != null) continue
        await io.upload(e.bucket, e.oldPath, readFileSync(backupFile(dir, e)), b.type)
        n++
    }
    return n
}

export function supabaseIo(sb) {
    const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }
    return {
        async size(bucket, path) {
            const { data, error } = await sb.storage.from(bucket).info(path)
            if (error) { if (error.status === 404 || error.statusCode === '404' || /not.?found/i.test(error.message)) return null; throw new Error(error.message) }
            return data.size ?? data.metadata?.size ?? null
        },
        async copy(bucket, from, to) { must(await sb.storage.from(bucket).copy(from, to)) },
        async download(bucket, path) {
            const blob = must(await sb.storage.from(bucket).download(path))
            return { bytes: Buffer.from(await blob.arrayBuffer()), type: blob.type }
        },
        async upload(bucket, path, bytes, type) { must(await sb.storage.from(bucket).upload(path, bytes, { contentType: type, upsert: false })) },
        async remove(bucket, paths) { must(await sb.storage.from(bucket).remove(paths)) },
        async getColumn(id, column) {
            return must(await sb.from('dad_registrations').select(column).eq('id', id).single())[column]
        },
        async setColumn(id, column, value, expected) {
            return must(await sb.from('dad_registrations').update({ [column]: value }).eq('id', id).eq(column, expected).select('id')).length
        },
    }
}

async function main() {
    const [mode] = process.argv.slice(2)
    const mapFile = process.argv[process.argv.indexOf('--map') + 1]
    const dirArg = process.argv.includes('--dir') ? process.argv[process.argv.indexOf('--dir') + 1] : null
    const needsDir = ['backup', 'cleanup', 'restore'].includes(mode)
    if (!['plan', 'verify', 'copy', 'backup', 'apply', 'rollback', 'cleanup', 'restore'].includes(mode) || !process.argv.includes('--map') || !mapFile || (needsDir && !dirArg)) {
        console.error('pakai: node scripts/dad-rename-objects.mjs <plan|verify|copy|backup|apply|rollback|cleanup|restore> --map <file-di-luar-repo> [--dir <folder-backup-di-luar-repo>]')
        process.exit(2)
    }
    const dir = dirArg && resolve(dirArg)
    if (dir && dir.startsWith(resolve('.'))) throw new Error('--dir harus di luar repo (isinya file pendaftar)')
    const { createClient } = await import('@supabase/supabase-js')
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi')
    const sb = createClient(url, key, { auth: { persistSession: false } })

    if (mode === 'plan') {
        if (existsSync(mapFile)) throw new Error('file mapping sudah ada; pakai nama lain agar mapping lama tidak tertimpa')
        const { data: rows, error } = await sb.from('dad_registrations').select('id, foto_url, bukti_pembayaran_path')
        if (error) throw new Error(error.message)
        const { entries, skipped } = planRenames(rows)
        writeFileSync(mapFile, JSON.stringify({ created: new Date().toISOString(), entries }, null, 1), { flag: 'wx' })
        console.log(`baris: ${rows.length}; akan di-rename: ${entries.length}; sudah UUID/dilewati: ${skipped}`)
        return
    }
    const { entries } = JSON.parse(readFileSync(mapFile, 'utf8'))
    const io = supabaseIo(sb)
    const progress = (i, n) => process.stdout.write(`\r${i}/${n}`)
    if (mode === 'verify') {
        const r = await verify(io, entries)
        console.log(`entri: ${r.entries}; DB nilai lama: ${r.dbOld}; DB path baru: ${r.dbNew}; objek lama ada: ${r.oldPresent}; objek baru ada: ${r.newPresent}; kesalahan: ${r.errors.length}`)
        for (const m of r.errors) console.log(`- ${m}`)
        if (r.errors.length) process.exit(1)
    }
    if (mode === 'copy') console.log(`\ndisalin dan sha256 cocok: ${await copyObjects(io, entries, progress)}/${entries.length}`)
    if (mode === 'backup') console.log(`dibackup: ${await backupOld(io, entries, dir)}/${entries.length} ke ${dir}`)
    if (mode === 'apply') console.log(`\nselesai: ${await apply(io, entries, progress, { copy: false })}/${entries.length}`)
    if (mode === 'rollback') console.log(`dikembalikan: ${await rollback(io, entries)} kolom`)
    if (mode === 'cleanup') console.log(`objek lama dihapus untuk ${await cleanup(io, entries, dir)} entri`)
    if (mode === 'restore') console.log(`diunggah ulang: ${await restoreOld(io, entries, dir)} objek lama`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(e => { console.error(`GAGAL: ${e.message}`); process.exit(1) })
}
