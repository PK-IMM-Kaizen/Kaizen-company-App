// Ekspor dashboard DAD: file ekspor memuat path objek, bukan signed URL bertoken (temuan V2).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCsvContent, buildDetailSummary, toDadRegistrant } from '../src/lib/dadExport.ts'
import { createZipBlob } from '../src/lib/zip.ts'

const SUPA = 'https://example.supabase.co/storage/v1/object'
const signed = (bucket, name) => `${SUPA}/sign/${bucket}/${name}?token=eyJhbGciOiJIUzI1NiJ9.rahasia`

const row = (over = {}) => ({
    id: 'a1',
    nama_lengkap: 'Budi',
    nomor_hp: '0812',
    nim: '2023',
    asal: 'Sidoarjo',
    tempat_lahir: 'Surabaya',
    tanggal_lahir: '2005-03-07',
    alamat_sekarang: 'Jl. Sutorejo',
    prodi: 'TI',
    status: 'pending',
    created_at: '2026-12-01T00:00:00Z',
    foto_url: '11111111-1111-4111-8111-111111111111.jpg',
    bukti_pembayaran_path: '22222222-2222-4222-8222-222222222222.pdf',
    ...over,
})

const mapRow = (over) => {
    const r = row(over)
    const fotoName = r.foto_url.split('/').pop()
    const buktiName = r.bukti_pembayaran_path ? r.bukti_pembayaran_path.split('/').pop() : ''
    return toDadRegistrant(
        r,
        new Map([[fotoName, signed('dad_photos', fotoName)]]),
        new Map(buktiName ? [[buktiName, signed('dad_payments', buktiName)]] : []),
    )
}

test('tampilan tetap memakai signed URL untuk foto dan bukti', () => {
    const r = mapRow()
    assert.match(r.fotoUrl, /\/object\/sign\/dad_photos\/.+\?token=/)
    assert.match(r.buktiPembayaranUrl, /\/object\/sign\/dad_payments\/.+\?token=/)
    assert.equal(r.buktiPembayaranPath, '22222222-2222-4222-8222-222222222222.pdf')
})

test('CSV: path objek, tanpa /object/sign/ dan token=, struktur 11 kolom', () => {
    const legacy = mapRow({
        id: 'a2',
        foto_url: `${SUPA}/public/dad_photos/1795-lama.jpg`,
        bukti_pembayaran_path: `${SUPA}/public/dad_payments/1795-lama%20bukti.png`,
    })
    const none = mapRow({ id: 'a3', bukti_pembayaran_path: null })
    const csv = buildCsvContent([mapRow(), legacy, none])
    assert.ok(csv.startsWith('\uFEFF'))
    assert.doesNotMatch(csv, /\/object\/sign\//)
    assert.doesNotMatch(csv, /token=/)
    const lines = csv.slice(1).split('\n')
    assert.equal(lines.length, 4)
    assert.equal(lines[0].split(';').length, 11)
    assert.equal(lines[0].split(';')[10], 'URL Bukti Pembayaran')
    const lastCol = lines.slice(1).map(l => l.split(';')[10])
    assert.deepEqual(lastCol, [
        '"dad_payments/22222222-2222-4222-8222-222222222222.pdf"',
        '"dad_payments/1795-lama bukti.png"',
        // '-' diawali tanda minus, jadi csvCell memberi awalan ' (perilaku lama, tidak diubah).
        `"'-"`,
    ])
})

test('ringkasan-detail.txt: path objek, tanpa /object/sign/ dan token=', () => {
    const txt = buildDetailSummary(mapRow())
    assert.doesNotMatch(txt, /\/object\/sign\//)
    assert.doesNotMatch(txt, /token=/)
    assert.match(txt, /^Bukti Pembayaran : dad_payments\/22222222-2222-4222-8222-222222222222\.pdf$/m)
    assert.match(buildDetailSummary(mapRow({ bukti_pembayaran_path: '' })), /^Bukti Pembayaran : Belum diunggah$/m)
})

test('CSV tetap menetralkan formula Excel', () => {
    const csv = buildCsvContent([mapRow({ nama_lengkap: '=HYPERLINK("x")' })])
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/)
})

test('path ekspor hanya dari field path, bukan hasil parsing signed URL', () => {
    // Bila kolom database berisi signed URL, nilai itu tidak boleh ikut terekspor.
    const r = mapRow({ bukti_pembayaran_path: signed('dad_payments', 'x.pdf') })
    assert.equal(r.buktiPembayaranPath, '')
    assert.doesNotMatch(buildCsvContent([r]) + buildDetailSummary(r), /token=|\/object\/sign\//)
})

test('ZIP detail: seluruh byte arsip tanpa /object/sign/ dan token=; bukti berupa isi file', async () => {
    const r = mapRow()
    const proofBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]) // "%PDF-", isi file hasil unduhan
    const enc = new TextEncoder()
    const blob = createZipBlob([
        { name: 'Detail-DAD-budi/data-detail.csv', data: enc.encode(buildCsvContent([r])) },
        { name: 'Detail-DAD-budi/ringkasan-detail.txt', data: enc.encode(buildDetailSummary(r)) },
        { name: 'Detail-DAD-budi/bukti-pembayaran.pdf', data: proofBytes },
    ])
    const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()))
    assert.doesNotMatch(text, /\/object\/sign\//)
    assert.doesNotMatch(text, /token=/)
    assert.ok(text.includes('%PDF-'))
    assert.ok(text.includes('dad_payments/22222222-2222-4222-8222-222222222222.pdf'))
})
