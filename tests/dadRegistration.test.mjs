// Unit test validasi pendaftaran DAD (dipakai form dan /api/dad/register).
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import {
    parseDadInput,
    isSafeObjectName,
    maxFotoSize,
    maxBuktiSize,
    DAD_PREPARE_LIMIT,
    DAD_COMPLETE_LIMIT,
    DAD_RATE_WINDOW_MS,
} from '../src/lib/dadRegistration.ts'
import { checkIpBurstRateLimit } from '../src/lib/loginGuard.ts'

const values = {
    namaLengkap: '  Budi Santoso ',
    nomorHp: '0812-3456-7890',
    tempatLahir: 'Surabaya',
    tanggalLahir: '2005-03-07',
    nim: '20231234',
    prodi: 'Teknik Informatika',
    asal: 'Sidoarjo',
    alamatSekarang: 'Jl. Sutorejo No. 59',
}
const ok = (over = {}) => ({
    values: { ...values, ...over.values },
    foto: { type: 'image/jpeg', size: 1000, ...over.foto },
    bukti: { type: 'application/pdf', size: 1000, ...over.bukti },
})

test('input valid diterima, teks di-trim, ekstensi dari MIME (bukan nama file)', () => {
    const r = parseDadInput(ok())
    assert.equal(r.ok, true)
    assert.equal(r.values.namaLengkap, 'Budi Santoso')
    assert.deepEqual([r.fotoExt, r.buktiExt], ['jpg', 'pdf'])
})

test('field wajib kosong atau bukan string ditolak', () => {
    assert.equal(parseDadInput(ok({ values: { nim: '' } })).field, 'nim')
    assert.equal(parseDadInput(ok({ values: { namaLengkap: 123 } })).field, 'namaLengkap')
    assert.equal(parseDadInput({}).ok, false)
    assert.equal(parseDadInput(null).ok, false)
    assert.equal(parseDadInput('x').ok, false)
})

test('isian terlalu panjang ditolak (tidak lewat form)', () => {
    assert.equal(parseDadInput(ok({ values: { alamatSekarang: 'x'.repeat(301) } })).field, 'alamatSekarang')
    assert.equal(parseDadInput(ok({ values: { alamatSekarang: 'x'.repeat(300) } })).ok, true)
    assert.equal(parseDadInput(ok({ values: { namaLengkap: 'x'.repeat(101) } })).field, 'namaLengkap')
})

test('tanggal lahir harus YYYY-MM-DD, tidak di masa depan', () => {
    assert.equal(parseDadInput(ok({ values: { tanggalLahir: '07/03/2005' } })).field, 'tanggalLahir')
    assert.equal(parseDadInput(ok({ values: { tanggalLahir: '2999-01-01' } })).field, 'tanggalLahir')
})

test('tipe file di luar daftar ditolak', () => {
    assert.equal(parseDadInput(ok({ foto: { type: 'image/svg+xml' } })).field, 'foto')
    assert.equal(parseDadInput(ok({ foto: { type: 'application/pdf' } })).field, 'foto')
    assert.equal(parseDadInput(ok({ bukti: { type: 'text/html' } })).field, 'bukti')
    assert.equal(parseDadInput(ok({ foto: { type: undefined } })).field, 'foto')
})

test('batas ukuran file: tepat di batas diterima, 1 byte lebih ditolak, 0 ditolak', () => {
    assert.equal(parseDadInput(ok({ foto: { size: maxFotoSize } })).ok, true)
    assert.equal(parseDadInput(ok({ foto: { size: maxFotoSize + 1 } })).field, 'foto')
    assert.equal(parseDadInput(ok({ bukti: { size: maxBuktiSize + 1 } })).field, 'bukti')
    assert.equal(parseDadInput(ok({ bukti: { size: 0 } })).field, 'bukti')
    assert.equal(parseDadInput(ok({ bukti: { size: 'besar' } })).field, 'bukti')
})

test('nama objek storage hanya UUID + ekstensi tetap', () => {
    assert.equal(isSafeObjectName('6f1c2b9e-0000-4000-8000-000000000000.jpg'), true)
    for (const bad of [
        '../6f1c2b9e-0000-4000-8000-000000000000.jpg',
        'folder/6f1c2b9e-0000-4000-8000-000000000000.jpg',
        '6f1c2b9e-0000-4000-8000-000000000000.exe',
        '6f1c2b9e-0000-4000-8000-000000000000.jpg/../x',
        'budi-santoso.jpg',
        '',
        null,
    ]) assert.equal(isSafeObjectName(bad), false, String(bad))
})

test('rate limit DAD: 60 prepare per 10 menit per IP, ke-61 ditolak, lalu pulih', () => {
    assert.deepEqual([DAD_PREPARE_LIMIT, DAD_COMPLETE_LIMIT, DAD_RATE_WINDOW_MS], [60, 120, 600_000])
    mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
    try {
        const opts = { scope: 'dad-prepare', max: DAD_PREPARE_LIMIT, windowMs: DAD_RATE_WINDOW_MS }
        const ip = '198.51.100.7' // satu IP NAT kampus untuk banyak pendaftar
        for (let i = 0; i < 60; i++) assert.equal(checkIpBurstRateLimit(ip, opts).allowed, true, `ke-${i + 1}`)
        const blocked = checkIpBurstRateLimit(ip, opts)
        assert.equal(blocked.allowed, false)
        assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 600)
        assert.equal(checkIpBurstRateLimit('198.51.100.8', opts).allowed, true)
        mock.timers.tick(DAD_RATE_WINDOW_MS + 1)
        assert.equal(checkIpBurstRateLimit(ip, opts).allowed, true)
    } finally {
        mock.timers.reset()
    }
})
