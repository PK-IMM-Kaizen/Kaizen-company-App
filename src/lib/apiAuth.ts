import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { createClient as createServerSupabase } from './supabase/server'
import { getSupabaseAdmin } from './supabase/admin'
import { getClientIp, verifySameOrigin } from './loginGuard'
import { auditSourceFrom } from './auditSource'
import { DASHBOARD_ROLES, normalizeRole } from './roles'
import { AUDIT_WARNING, buildAccountAuditRow, type AccountAuditEntry } from './accountAudit'

// Shared helpers for Route Handlers that manage accounts (server only).

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const NO_STORE = { 'Cache-Control': 'no-store' }

export function jsonError(message: string, status: number) {
    return NextResponse.json({ error: message }, { status, headers: NO_STORE })
}

// Log the real error on the server; send only a generic message to the client.
export function serverError(context: string, error: unknown, publicMessage: string, status = 400) {
    console.error(`[api/users] ${context}:`, error instanceof Error ? error.message : (error as { message?: string })?.message ?? error)
    return jsonError(publicMessage, status)
}

type AuthResult = { error: NextResponse; user?: undefined } | { error?: undefined; user: User }

export function requireSuperAdmin(request: Request, opts: { mutation: boolean }): Promise<AuthResult> {
    return requireRole(request, opts, role => role === 'superadmin')
}

// admin atau superadmin (akun dashboard aktif; akun yang di-ban gagal di getUser()).
export function requireDashboardUser(request: Request, opts: { mutation: boolean }): Promise<AuthResult> {
    return requireRole(request, opts, role => (DASHBOARD_ROLES as readonly string[]).includes(role))
}

async function requireRole(
    request: Request,
    { mutation }: { mutation: boolean },
    allowed: (role: string) => boolean
): Promise<AuthResult> {
    if (mutation && !verifySameOrigin(request)) {
        return { error: jsonError('Permintaan tidak diizinkan.', 403) }
    }

    const supabase = await createServerSupabase()
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
        return { error: jsonError('Unauthorized', 401) }
    }

    const { data: profile, error: profileError } = await getSupabaseAdmin()
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (profileError || !allowed(normalizeRole(profile?.role) ?? '')) {
        return { error: jsonError('Forbidden', 403) }
    }

    return { user }
}

// Satu baris audit pengelolaan akun, ditulis service role SETELAH tindakan selesai.
// Tidak pernah melempar: bila gagal, tindakan utama tetap dianggap berhasil (lihat auditedJson).
export async function writeAccountAudit(entry: AccountAuditEntry): Promise<boolean> {
    try {
        const row = buildAccountAuditRow(entry)
        const { error } = await getSupabaseAdmin().from('system_logs').insert([row])
        if (error) throw error
        return true
    } catch (err) {
        const reason = err instanceof Error ? err.message : (err as { message?: string })?.message ?? 'unknown'
        console.error(`[audit] log audit gagal ditulis (request ${entry.requestId}, ${entry.action}): ${reason}`)
        return false
    }
}

// Respons sukses; bila log audit gagal, tambahkan peringatan dan request id untuk penelusuran.
export function auditedJson(body: Record<string, unknown>, auditOk: boolean, requestId: string) {
    const payload = auditOk ? body : { ...body, warning: AUDIT_WARNING, request_id: requestId }
    return NextResponse.json(payload, { headers: NO_STORE })
}

// Email akun target dibaca sebelum tindakan (wajib untuk hapus: sesudahnya tidak bisa dicari lagi).
export async function readTargetEmail(id: string): Promise<string | null> {
    try {
        const { data, error } = await getSupabaseAdmin().auth.admin.getUserById(id)
        return error ? null : data.user?.email ?? null
    } catch {
        return null
    }
}

// Aktor untuk log audit: identitas dari sesi terverifikasi, sumber berupa HMAC IP + perangkat.
export function auditActor(request: Request, user: User) {
    return { id: user.id, email: user.email, source: auditSourceFrom(getClientIp(request), request.headers.get('user-agent')) }
}
