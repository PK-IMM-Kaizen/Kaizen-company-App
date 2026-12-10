import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { createClient as createServerSupabase } from './supabase/server'
import { getSupabaseAdmin } from './supabase/admin'
import { verifySameOrigin } from './loginGuard'
import { normalizeRole } from './roles'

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

export async function requireSuperAdmin(request: Request, { mutation }: { mutation: boolean }): Promise<AuthResult> {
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

    if (profileError || normalizeRole(profile?.role) !== 'superadmin') {
        return { error: jsonError('Forbidden', 403) }
    }

    return { user }
}
