import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Server-only Supabase client that uses the service-role key and bypasses RLS.
// Import it ONLY from Route Handlers / server code. Never from a 'use client' file.
if (typeof window !== 'undefined') {
    throw new Error('lib/supabase/admin must never be imported in browser code')
}

let cached: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
    if (cached) return cached

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !serviceKey) {
        throw new Error('Supabase admin client is not configured')
    }

    cached = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    })
    return cached
}
