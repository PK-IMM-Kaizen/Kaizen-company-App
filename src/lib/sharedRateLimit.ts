import crypto from 'node:crypto'

// Rate limit bersama lintas instance Vercel (O1–O3), disimpan di Postgres lewat
// public.rate_limit_hit (supabase/migrations/20261229000000_shared_rate_limit.sql).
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
    try {
        const { data, error } = await getClient().rpc('rate_limit_hit', {
            p_key: key,
            p_max: max,
            p_window_seconds: windowSeconds,
        })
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
