// Pengganti src/lib/supabase/admin untuk test. Klien dibentuk oleh test lewat globalThis.__fakeSupabase.
export function getSupabaseAdmin() {
    return globalThis.__fakeSupabase.admin
}
