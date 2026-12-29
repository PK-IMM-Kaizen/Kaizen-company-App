import crypto from 'node:crypto'

// Rate limit bersama lintas instance Vercel (O1–O3), disimpan di Postgres lewat
// public.rate_limit_hit / rate_limit_reserve / rate_limit_release / rate_limit_commit / rate_limit_reset
// (supabase/migrations/20261229000000_shared_rate_limit.sql).
// Kunci berisi hash, bukan IP atau email mentah.

type RpcClient = {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}

let warned = false

export function rateLimitKey(scope: string, value: string): string {
    return `${scope}:${crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 32)}`
}

// true = masih dalam batas, false = melewati batas, null = penghitung bersama tidak tersedia
// (migrasi belum diterapkan atau DB error). Pemanggil tetap memakai batas memori per instance,
// jadi null tidak pernah membuka akses yang sebelumnya tertutup.
export async function sharedRateLimitHit(
    getClient: () => RpcClient,
    key: string,
    max: number,
    windowSeconds: number
): Promise<boolean | null> {
    return callBoolean(getClient, 'rate_limit_hit', { p_key: key, p_max: max, p_window_seconds: windowSeconds })
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Login: pesan satu slot di penghitung IP dan (bila emailKey ada) email secara atomik SEBELUM autentikasi.
// string = id reservasi, 'blocked' = batas tercapai, null = penghitung bersama tidak tersedia.
export async function sharedRateLimitReserve(
    getClient: () => RpcClient,
    ipKey: string,
    ipMax: number,
    emailKey: string | null,
    emailMax: number,
    windowSeconds: number
): Promise<string | 'blocked' | null> {
    try {
        const { data, error } = await getClient().rpc('rate_limit_reserve', {
            p_ip_key: ipKey,
            p_ip_max: ipMax,
            p_email_key: emailKey,
            p_email_max: emailKey ? emailMax : null,
            p_window_seconds: windowSeconds,
        })
        if (error) {
            warnOnce(error.message)
            return null
        }
        if (data === null) return 'blocked'
        if (typeof data === 'string' && UUID_RE.test(data)) return data
        warnOnce('respons bukan uuid')
        return null
    } catch (err) {
        warnOnce(err instanceof Error ? err.message : String(err))
        return null
    }
}

// Menyelesaikan reservasi: 'commit' = percobaan ditolak (slot tetap terhitung sampai jendela habis),
// 'release' = berhasil atau gangguan layanan (slot dikembalikan). Tanpa id (penghitung tidak tersedia): tidak apa-apa.
export async function sharedRateLimitSettle(
    getClient: () => RpcClient,
    reservationId: string | null,
    outcome: 'commit' | 'release'
): Promise<boolean | null> {
    if (!reservationId) return null
    return callBoolean(getClient, outcome === 'commit' ? 'rate_limit_commit' : 'rate_limit_release', { p_id: reservationId })
}

// Hapus penghitung satu kunci. true = berhasil, null = tidak tersedia (penghitung akan kedaluwarsa sendiri).
export async function sharedRateLimitReset(getClient: () => RpcClient, key: string): Promise<true | null> {
    try {
        const { error } = await getClient().rpc('rate_limit_reset', { p_key: key })
        if (error) {
            warnOnce(error.message)
            return null
        }
        return true
    } catch (err) {
        warnOnce(err instanceof Error ? err.message : String(err))
        return null
    }
}

async function callBoolean(
    getClient: () => RpcClient,
    fn: string,
    args: Record<string, unknown>
): Promise<boolean | null> {
    try {
        const { data, error } = await getClient().rpc(fn, args)
        if (error || typeof data !== 'boolean') {
            warnOnce(error?.message ?? 'respons bukan boolean')
            return null
        }
        return data
    } catch (err) {
        warnOnce(err instanceof Error ? err.message : String(err))
        return null
    }
}

function warnOnce(message: string) {
    if (warned) return
    warned = true
    console.error('[sharedRateLimit] penghitung bersama tidak tersedia, memakai batas per instance:', message)
}
