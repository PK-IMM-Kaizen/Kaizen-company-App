// V1: ganti nama objek DAD lama (`<timestamp>-<nama>.<ext>`) menjadi `<uuid>.<ext>`, tanpa
// kehilangan file atau rujukan. Rencana dan langkah: docs/security/DAD_STORAGE_RENAME_V1.md.
//
//   node scripts/dad-rename-objects.mjs plan     --map <file>   baca saja; tulis mapping baru
//   node scripts/dad-rename-objects.mjs apply    --map <file>   copy -> verifikasi ukuran -> update path
//   node scripts/dad-rename-objects.mjs rollback --map <file>   kembalikan path lama, hapus salinan baru
//   node scripts/dad-rename-objects.mjs cleanup  --map <file>   hapus objek lama (TIDAK bisa dibatalkan)
//
// Butuh NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di environment.
// File mapping memuat nama objek lama (berisi nama pendaftar): simpan di luar repo dan hapus
// setelah cleanup. Selain plan, setiap langkah menulis ke produksi dan butuh persetujuan.

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { storagePath } from '../src/lib/dadExport.ts'

const UUID_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/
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

// io: { size(bucket, path) -> number|null, copy(bucket, from, to), setColumn(id, column, value, expected) -> rows,
//       remove(bucket, paths) }. Berhenti pada kesalahan pertama; baris yang belum di-update tetap utuh.
export async function apply(io, entries, log = () => {}) {
    let done = 0
    for (const e of entries) {
        const oldSize = await io.size(e.bucket, e.oldPath)
        if (oldSize == null) throw new Error(`objek lama tidak ada (${e.bucket}, baris ${e.id})`)
        if ((await io.size(e.bucket, e.newPath)) == null) await io.copy(e.bucket, e.oldPath, e.newPath)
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
    let restored = 0
    for (const e of entries) {
        restored += await io.setColumn(e.id, e.column, e.oldValue, e.newPath)
        if ((await io.getColumn(e.id, e.column)) !== e.oldValue) throw new Error(`baris ${e.id} tidak kembali ke nilai lama`)
        if ((await io.size(e.bucket, e.newPath)) != null) await io.remove(e.bucket, [e.newPath])
    }
    return restored
}

// Hapus objek lama hanya bila baris sudah menunjuk ke objek baru dan objek baru ada.
export async function cleanup(io, entries) {
    const ready = []
    for (const e of entries) {
        if ((await io.getColumn(e.id, e.column)) !== e.newPath) throw new Error(`baris ${e.id} belum memakai path baru`)
        if ((await io.size(e.bucket, e.newPath)) == null) throw new Error(`objek baru baris ${e.id} tidak ada`)
        ready.push(e)
    }
    for (const bucket of new Set(ready.map(e => e.bucket))) {
        const paths = ready.filter(e => e.bucket === bucket && e.oldPath !== e.newPath).map(e => e.oldPath)
        for (let i = 0; i < paths.length; i += 100) await io.remove(bucket, paths.slice(i, i + 100))
    }
    return ready.length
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
    if (!['plan', 'apply', 'rollback', 'cleanup'].includes(mode) || !process.argv.includes('--map') || !mapFile) {
        console.error('pakai: node scripts/dad-rename-objects.mjs <plan|apply|rollback|cleanup> --map <file-di-luar-repo>')
        process.exit(2)
    }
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
    if (mode === 'apply') console.log(`selesai: ${await apply(io, entries, (i, n) => process.stdout.write(`\r${i}/${n}`))}/${entries.length}`)
    if (mode === 'rollback') console.log(`dikembalikan: ${await rollback(io, entries)} kolom`)
    if (mode === 'cleanup') console.log(`objek lama dihapus untuk ${await cleanup(io, entries)} entri`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(e => { console.error(`GAGAL: ${e.message}`); process.exit(1) })
}
