// Audit pengelolaan akun (Fase 1): membentuk baris public.system_logs dari data yang sudah
// diverifikasi server. Tanpa import agar bisa diuji langsung dengan node --test.
// Penulisan ke DB ada di writeAccountAudit (src/lib/apiAuth.ts).

export const ACCOUNT_AUDIT_ACTIONS = [
    'Akun Dibuat',
    'Role Diubah',
    'Kata Sandi Diganti',
    'Akun Dinonaktifkan',
    'Akun Diaktifkan',
    'Akun Dihapus',
] as const
export type AccountAuditAction = (typeof ACCOUNT_AUDIT_ACTIONS)[number]

export const ACCOUNT_AUDIT_RESULTS = ['berhasil', 'gagal', 'ditolak'] as const
export type AccountAuditResult = (typeof ACCOUNT_AUDIT_RESULTS)[number]

export const ACCOUNT_AUDIT_MODULE = 'Pengguna & Akses'
export const AUDIT_WARNING = 'Tindakan berhasil, tetapi log audit gagal ditulis.'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ROLE_VALUE = (v: unknown) => typeof v === 'string' && /^[a-z]{1,20}$/.test(v)

// Satu-satunya metadata yang boleh disimpan. Kunci lain, dan nilai yang tidak lolos aturan, dibuang.
const METADATA_RULES: Record<string, (v: unknown) => boolean> = {
    role: ROLE_VALUE,
    role_lama: ROLE_VALUE,
    role_baru: ROLE_VALUE,
    kata_sandi_diubah: v => v === true,
    rollback_berhasil: v => typeof v === 'boolean',
    kode_galat: v => typeof v === 'string' && /^[a-z_]{1,40}$/.test(v),
}

export type AccountAuditEntry = {
    action: AccountAuditAction
    result: AccountAuditResult
    // Dari sesi terverifikasi requireSuperAdmin(), tidak pernah dari body request.
    // source: HMAC IP + ringkasan perangkat dari auditSource.ts (Fase 2); IP mentah tidak pernah ada di sini.
    actor: { id: string; email?: string | null; source?: { ip_hmac?: unknown; perangkat?: unknown } | null }
    targetId?: string | null
    targetEmail?: string | null
    metadata?: Record<string, unknown>
    requestId: string
}

export type SystemLogRow = {
    admin_name: string
    user_email: string
    action: AccountAuditAction
    target: string | null
    type: 'users'
    module: typeof ACCOUNT_AUDIT_MODULE
    details: string
}

export function pickAuditMetadata(metadata: Record<string, unknown> | undefined): Record<string, unknown> {
    const safe: Record<string, unknown> = {}
    if (!metadata) return safe
    for (const [key, value] of Object.entries(metadata)) {
        const rule = Object.hasOwn(METADATA_RULES, key) ? METADATA_RULES[key] : undefined
        if (rule && rule(value)) safe[key] = value
    }
    return safe
}

// Hanya bentuk yang dihasilkan auditSource.ts yang disimpan; lainnya dibuang.
function cleanSource(source: AccountAuditEntry['actor']['source']) {
    if (!source) return undefined
    const ip = typeof source.ip_hmac === 'string' && /^ip_[0-9a-f]{16}$/.test(source.ip_hmac) ? source.ip_hmac : null
    const device = typeof source.perangkat === 'string' && /^[A-Za-z ]{1,20}\/[A-Za-z]{1,10}$/.test(source.perangkat) ? source.perangkat : 'Lainnya/Lainnya'
    return { ip_hmac: ip, perangkat: device }
}

function cleanEmail(email: unknown): string | null {
    if (typeof email !== 'string') return null
    const trimmed = email.trim().toLowerCase()
    return trimmed.length > 0 && trimmed.length <= 254 && !/\s/.test(trimmed) ? trimmed : null
}

// Melempar galat untuk entri yang tidak valid: itu bug pemanggil, bukan input pengguna.
export function buildAccountAuditRow(entry: AccountAuditEntry): SystemLogRow {
    if (!(ACCOUNT_AUDIT_ACTIONS as readonly string[]).includes(entry.action)) {
        throw new Error('accountAudit: action tidak dikenal')
    }
    if (!(ACCOUNT_AUDIT_RESULTS as readonly string[]).includes(entry.result)) {
        throw new Error('accountAudit: result tidak dikenal')
    }
    if (!entry.actor || !UUID_RE.test(entry.actor.id)) {
        throw new Error('accountAudit: actor tidak valid')
    }
    if (!UUID_RE.test(entry.requestId)) {
        throw new Error('accountAudit: requestId tidak valid')
    }

    const actorEmail = cleanEmail(entry.actor.email) ?? 'Unknown'
    const targetId = typeof entry.targetId === 'string' && UUID_RE.test(entry.targetId) ? entry.targetId : null

    return {
        admin_name: actorEmail,
        user_email: actorEmail,
        action: entry.action,
        target: cleanEmail(entry.targetEmail),
        type: 'users',
        module: ACCOUNT_AUDIT_MODULE,
        details: JSON.stringify({
            hasil: entry.result,
            actor_id: entry.actor.id,
            target_id: targetId,
            request_id: entry.requestId,
            metadata: pickAuditMetadata(entry.metadata),
            sumber: cleanSource(entry.actor.source),
        }),
    }
}

// Ringkasan satu baris untuk daftar aktivitas dashboard. Tidak pernah menampilkan JSON mentah
// (actor_id, target_id, request_id, metadata). Log akun: "AKSI — EMAIL", ditambah hasil bila
// bukan berhasil, supaya "Akun Dihapus" yang gagal tidak terbaca sebagai penghapusan.
const RESULT_LABEL: Record<string, string> = { gagal: ' (gagal)', ditolak: ' (ditolak)' }
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : '')

export function formatActivitySummary(log: { action?: unknown; target?: unknown; module?: unknown; details?: unknown }): string {
    const action = text(log.action, 80)
    const target = text(log.target, 254)
    const details = text(log.details, 500)

    if (log.module === ACCOUNT_AUDIT_MODULE && (ACCOUNT_AUDIT_ACTIONS as readonly string[]).includes(action)) {
        let suffix = ' (hasil tidak diketahui)'
        try {
            const hasil = (JSON.parse(details) as { hasil?: unknown })?.hasil
            if (hasil === 'berhasil') suffix = ''
            else if (typeof hasil === 'string' && Object.hasOwn(RESULT_LABEL, hasil)) suffix = RESULT_LABEL[hasil]
        } catch {
            // details bukan JSON audit: tampilkan aksi saja, hasil tidak diketahui.
        }
        return `${action} — ${target || 'email tidak tersedia'}${suffix}`
    }

    // Log lama: teks details apa adanya; details berbentuk JSON yang tidak dikenal tidak dirender.
    if (details && !/^[[{]/.test(details)) return details
    return `${action} ${target}`.trim() || 'Aktivitas tanpa keterangan'
}
