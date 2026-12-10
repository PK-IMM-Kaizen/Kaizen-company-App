import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { createClient as createServerSupabase } from './supabase/server'
import { getSupabaseAdmin } from './supabase/admin'
import { verifySameOrigin } from './loginGuard'
import { DASHBOARD_ROLES, normalizeRole } from './roles'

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
