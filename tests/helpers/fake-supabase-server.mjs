// Pengganti src/lib/supabase/server untuk test: sesi pengguna dari globalThis.__fakeSupabase.session.
export async function createClient() {
    return globalThis.__fakeSupabase.server
}
