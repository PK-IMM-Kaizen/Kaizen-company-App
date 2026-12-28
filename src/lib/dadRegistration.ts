// Aturan pendaftaran DAD yang dipakai bersama oleh form (browser) dan /api/dad/register (server).
// Tanpa import lain, supaya bisa diuji langsung dengan `node --test`.

export type FieldName =
    | 'namaLengkap'
    | 'nomorHp'
    | 'tempatLahir'
    | 'tanggalLahir'
    | 'nim'
    | 'prodi'
    | 'asal'
    | 'alamatSekarang'

export type FormValues = Record<FieldName, string>
export type FieldErrors = Partial<Record<FieldName, string>>

export const FIELD_NAMES: FieldName[] = [
    'namaLengkap', 'nomorHp', 'tempatLahir', 'tanggalLahir', 'nim', 'prodi', 'asal', 'alamatSekarang'
]

// Rate limit /api/dad/register per IP. Longgar karena mahasiswa di Wi-Fi kampus berbagi satu IP
// publik (NAT); cukup untuk menahan skrip yang mengirim ratusan permintaan. complete boleh 2x
// prepare: upload gagal memanggil complete untuk membersihkan file, lalu pendaftar mengulang.
export const DAD_RATE_WINDOW_MS = 10 * 60 * 1000
export const DAD_PREPARE_LIMIT = 60
export const DAD_COMPLETE_LIMIT = 120

export const maxFotoSize = 10 * 1024 * 1024
export const maxBuktiSize = 5 * 1024 * 1024

// Sama dengan allowed_mime_types bucket di supabase/migrations/20261210000000_security_hardening.sql.
const IMAGE_EXT: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
}
export const FOTO_MIME_EXT: Record<string, string> = IMAGE_EXT
export const BUKTI_MIME_EXT: Record<string, string> = { ...IMAGE_EXT, 'application/pdf': 'pdf' }

// Batas atas panjang teks: menolak isian raksasa yang dikirim tanpa lewat form.
const MAX_LEN: Record<FieldName, number> = {
    namaLengkap: 100,
    nomorHp: 20,
    tempatLahir: 60,
    tanggalLahir: 10,
    nim: 20,
    prodi: 80,
    asal: 100,
    alamatSekarang: 300,
}

const tooLong = (name: FieldName, v: string) =>
    v.trim().length > MAX_LEN[name] ? `Maksimal ${MAX_LEN[name]} karakter.` : ''

export const validators: Record<FieldName, (v: string) => string> = {
    namaLengkap: v =>
        v.trim().length < 3 ? 'Tulis nama lengkap sesuai identitas, minimal 3 huruf.' : tooLong('namaLengkap', v),
    nomorHp: v => {
        const cleaned = v.replace(/\D/g, '')
        if (!cleaned) return 'Isi nomor WhatsApp/HP aktif.'
        if (cleaned.length < 10 || cleaned.length > 14)
            return 'Nomor HP tidak valid (minimal 10 dan maksimal 14 digit).'
        return tooLong('nomorHp', v)
    },
    tempatLahir: v => (!v.trim() ? 'Isi kota tempat kamu lahir.' : tooLong('tempatLahir', v)),
    tanggalLahir: v => {
        if (!v) return 'Pilih tanggal lahir.'
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Tanggal lahir tidak valid.'
        const d = new Date(v)
        if (Number.isNaN(d.getTime()) || d > new Date() || d.getFullYear() < 1970)
            return 'Tanggal lahir tidak valid.'
        return ''
    },
    nim: v => (/^[A-Za-z0-9.\-]{5,20}$/.test(v.trim()) ? '' : 'NIM tidak valid, periksa lagi (5 sampai 20 karakter).'),
    prodi: v => (!v.trim() ? 'Isi program studimu.' : tooLong('prodi', v)),
    asal: v => (!v.trim() ? 'Isi daerah asalmu.' : tooLong('asal', v)),
    alamatSekarang: v =>
        v.trim().length < 5 ? 'Tulis alamat tinggal atau kos dengan lebih lengkap.' : tooLong('alamatSekarang', v),
}

export type FileMeta = { type: string; size: number }

// Memeriksa input mentah dari request. Mengembalikan nilai yang sudah di-trim, atau pesan error.
export function parseDadInput(raw: unknown):
    | { ok: true; values: FormValues; fotoExt: string; buktiExt: string }
    | { ok: false; error: string; field?: string } {
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'Format data tidak valid.' }
    const body = raw as { values?: unknown; foto?: unknown; bukti?: unknown }
    const input = (body.values && typeof body.values === 'object' ? body.values : {}) as Record<string, unknown>

    const values = {} as FormValues
    for (const name of FIELD_NAMES) {
        const v = typeof input[name] === 'string' ? (input[name] as string) : ''
        const msg = validators[name](v)
        if (msg) return { ok: false, error: msg, field: name }
        values[name] = v.trim()
    }

    const foto = checkFile(body.foto, FOTO_MIME_EXT, maxFotoSize, 'Foto')
    if ('error' in foto) return { ok: false, error: foto.error, field: 'foto' }
    const bukti = checkFile(body.bukti, BUKTI_MIME_EXT, maxBuktiSize, 'Bukti pembayaran')
    if ('error' in bukti) return { ok: false, error: bukti.error, field: 'bukti' }

    return { ok: true, values, fotoExt: foto.ext, buktiExt: bukti.ext }
}

function checkFile(raw: unknown, allowed: Record<string, string>, maxSize: number, label: string):
    | { ext: string }
    | { error: string } {
    const meta = (raw && typeof raw === 'object' ? raw : {}) as Partial<FileMeta>
    const ext = typeof meta.type === 'string' ? allowed[meta.type.toLowerCase()] : undefined
    if (!ext) return { error: `${label}: format file tidak didukung.` }
    if (typeof meta.size !== 'number' || !Number.isFinite(meta.size) || meta.size <= 0)
        return { error: `${label}: file kosong atau tidak terbaca.` }
    if (meta.size > maxSize) return { error: `${label}: ukuran maksimal ${Math.round(maxSize / 1024 / 1024)}MB.` }
    return { ext }
}

// Nama objek storage yang aman: UUID + ekstensi dari daftar tetap. Menolak path, "..", dan
// nama buatan sendiri, sehingga tiket tidak bisa menunjuk ke file milik pendaftar lain.
const OBJECT_NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif|heic|heif|pdf)$/
export function isSafeObjectName(name: unknown): name is string {
    return typeof name === 'string' && OBJECT_NAME_RE.test(name)
}
