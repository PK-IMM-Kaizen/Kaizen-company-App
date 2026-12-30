// Identitas sumber untuk log audit (Fase 2): IP tidak pernah disimpan mentah, hanya HMAC-nya,
// dan user-agent hanya diringkas ("Chrome/Windows"). Hanya server: memakai secret server.
// Tanpa import relatif agar bisa diuji langsung dengan node --test.
import crypto from 'node:crypto'

// Kunci HMAC diturunkan dari LOGIN_GUARD_SECRET dengan label domain, jadi tidak ada env baru dan
// nilai HMAC log tidak bisa dipakai sebagai tanda tangan cookie penjaga login (atau sebaliknya).
const KEY_LABEL = 'kaizen-audit-ip-v1'

export const IP_HASH_RE = /^ip_[0-9a-f]{16}$/

// null bila secret tidak ada atau IP tidak diketahui: lebih baik "tidak tersedia" daripada hash
// dengan kunci sementara yang tidak bisa dicocokkan antar-instance.
export function hashIp(ip: string | null | undefined, secret: string | undefined = process.env.LOGIN_GUARD_SECRET): string | null {
    if (!secret || typeof ip !== 'string') return null
    const value = ip.trim().toLowerCase()
    if (!value || value === 'unknown' || value.length > 64) return null
    const key = crypto.createHmac('sha256', secret).update(KEY_LABEL).digest()
    return `ip_${crypto.createHmac('sha256', key).update(value).digest('hex').slice(0, 16)}`
}

const BROWSERS: [RegExp, string][] = [
    [/\bEdg(e|A|iOS)?\//, 'Edge'],
    [/\b(OPR|Opera)\//, 'Opera'],
    [/\bSamsungBrowser\//, 'Samsung Internet'],
    [/\b(Firefox|FxiOS)\//, 'Firefox'],
    [/\b(Chrome|CriOS|Chromium)\//, 'Chrome'],
    [/\bVersion\/[\d.]+.*Safari\//, 'Safari'],
    [/\b(curl|Wget|python-requests|node-fetch|undici|Go-http-client|axios)\b/i, 'Skrip'],
    [/bot|crawler|spider/i, 'Bot'],
]
const SYSTEMS: [RegExp, string][] = [
    [/Android/, 'Android'],
    [/iPhone|iPad|iPod/, 'iOS'],
    [/Windows/, 'Windows'],
    [/Mac OS X|Macintosh/, 'macOS'],
    [/CrOS/, 'ChromeOS'],
    [/Linux/, 'Linux'],
]

export const DEVICE_LABELS = new Set(
    BROWSERS.map(b => b[1]).concat('Lainnya').flatMap(b => SYSTEMS.map(s => `${b}/${s[1]}`).concat(`${b}/Lainnya`))
)

// Hanya keluarga browser dan sistem operasi dari daftar tetap; versi dan detail lain dibuang.
export function summarizeUserAgent(ua: string | null | undefined): string {
    const value = typeof ua === 'string' ? ua.slice(0, 512) : ''
    const browser = BROWSERS.find(([re]) => re.test(value))?.[1] ?? 'Lainnya'
    const system = SYSTEMS.find(([re]) => re.test(value))?.[1] ?? 'Lainnya'
    return `${browser}/${system}`
}

export type AuditSource = { ip_hmac: string | null; perangkat: string }

export function auditSourceFrom(ip: string | null | undefined, userAgent: string | null | undefined): AuditSource {
    return { ip_hmac: hashIp(ip), perangkat: summarizeUserAgent(userAgent) }
}

// Teks untuk log login (kolom details berupa teks bebas sejak awal).
export function describeSource(source: AuditSource): string {
    return `Sumber: ${source.ip_hmac ?? 'ip tidak tersedia'}, ${source.perangkat}`
}
