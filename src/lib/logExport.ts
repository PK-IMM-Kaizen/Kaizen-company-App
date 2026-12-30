// Ekspor bulanan system_logs ke CSV untuk arsip internal. Tanpa import agar bisa diuji dengan node --test.
// Arsip tidak boleh memuat IP mentah, user-agent penuh, token, atau secret: semua teks disaring di sini.

export const EXPORT_COLUMNS = ['waktu_utc', 'aksi', 'modul', 'tipe', 'aktor', 'target', 'keterangan'] as const

export type LogRow = {
    created_at?: unknown
    action?: unknown
    module?: unknown
    type?: unknown
    user_email?: unknown
    admin_name?: unknown
    target?: unknown
    details?: unknown
}

// "2026-12" -> rentang [awal, akhir) dalam UTC; null bila format atau bulan tidak valid.
export function monthRange(value: string | null): { start: string; end: string } | null {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? '')
    if (!m) return null
    const year = Number(m[1])
    const month = Number(m[2])
    if (year < 2020 || year > 2100) return null
    return {
        start: new Date(Date.UTC(year, month - 1, 1)).toISOString(),
        end: new Date(Date.UTC(year, month, 1)).toISOString(),
    }
}

const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
// Minimal 4 grup penuh, atau bentuk ringkas dengan "::"; jam "10:30:45" tidak ikut tersamarkan.
const IPV6 = /\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b|\b(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?\b/gi
const SECRETS = [
    /\beyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+){0,2}/g, // JWT
    /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+/g,
    /\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
    /\b(?:password|passwd|kata_?sandi|token|secret|cookie|apikey|api_key)\s*[:=]\s*\S+/gi,
]

// Log login lama (sebelum Fase 2) menyimpan "IP: x, UA: y" mentah; arsip menyamarkannya.
export function scrubText(value: unknown, max = 2000): string {
    if (value === null || value === undefined) return ''
    let text = String(value).slice(0, max)
    // UA lama ditulis terakhir: "(IP: x, UA: Mozilla/5.0 (Windows ...) ...)"; ia sendiri berisi kurung,
    // jadi disamarkan sampai akhir teks, bukan sampai ")" pertama.
    text = text.replace(/UA: [\s\S]*$/, 'UA: [disamarkan])')
    text = text.replace(IPV4, '[ip disamarkan]').replace(IPV6, '[ip disamarkan]')
    for (const re of SECRETS) text = text.replace(re, '[disamarkan]')
    return text
}

// Sel CSV: kutip ganda, dan cegah formula injection di spreadsheet (=, +, -, @, tab, CR).
function cell(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return `"${safe.replace(/"/g, '""')}"`
}

export function toCsv(rows: LogRow[]): string {
    const lines = [EXPORT_COLUMNS.join(',')]
    for (const row of rows) {
        const time = typeof row.created_at === 'string' ? new Date(row.created_at) : null
        lines.push([
            time && !Number.isNaN(time.getTime()) ? time.toISOString() : '',
            scrubText(row.action, 120),
            scrubText(row.module, 80),
            scrubText(row.type, 40),
            scrubText(row.user_email || row.admin_name, 254),
            scrubText(row.target, 300),
            scrubText(row.details),
        ].map(cell).join(','))
    }
    // BOM agar Excel membaca UTF-8; CRLF sesuai RFC 4180.
    return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
