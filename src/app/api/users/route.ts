import { NextResponse } from 'next/server'
import { createClient as createServerSupabase } from '../../../lib/supabase/server'
import { getSupabaseAdmin } from '../../../lib/supabase/admin'
import { verifySameOrigin } from '../../../lib/loginGuard'
import { DASHBOARD_ROLES, normalizeRole } from '../../../lib/roles'

const ALLOWED_ROLES = new Set<string>(DASHBOARD_ROLES)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NO_STORE = { 'Cache-Control': 'no-store' }

function jsonError(message: string, status: number) {
    return NextResponse.json({ error: message }, { status, headers: NO_STORE })
}

// Log the real error on the server; send only a generic message to the client.
function serverError(context: string, error: unknown, publicMessage: string, status = 400) {
    console.error(`[api/users] ${context}:`, error instanceof Error ? error.message : error)
    return jsonError(publicMessage, status)
}

function isValidPassword(password: unknown): password is string {
    return typeof password === 'string' && password.length >= 8 && password.length <= 72
}

async function requireSuperAdmin(request: Request, { mutation }: { mutation: boolean }) {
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

export async function GET(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: false })
    if (auth.error) return auth.error

    const { data: users, error } = await getSupabaseAdmin()
        .from('profiles')
        .select('*')
        .order('email', { ascending: true })

    if (error) return serverError('list users', error, 'Gagal memuat data pengguna.', 500)
    return NextResponse.json({ users }, { headers: NO_STORE })
}

export async function POST(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error

    let body: { email?: unknown; password?: unknown; role?: unknown }
    try {
        body = await request.json()
    } catch {
        return jsonError('Format data tidak valid.', 400)
    }

    const cleanEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const cleanRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'admin'

    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
        return jsonError('Format email tidak valid', 400)
    }
    if (!isValidPassword(body.password)) {
        return jsonError('Kata sandi harus 8-72 karakter', 400)
    }
    if (!ALLOWED_ROLES.has(cleanRole)) {
        return jsonError('Role tidak valid', 400)
    }

    const admin = getSupabaseAdmin()
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
        email: cleanEmail,
        password: body.password,
        email_confirm: true,
    })

    if (authError || !authData.user) {
        return serverError('create user', authError, 'Gagal membuat akun. Pastikan email belum terdaftar.')
    }

    const { error: profileError } = await admin
        .from('profiles')
        .update({ role: cleanRole })
        .eq('id', authData.user.id)

    if (profileError) return serverError('set role', profileError, 'Akun dibuat, tetapi role gagal disimpan.')

    return NextResponse.json({ success: true, message: 'Akun berhasil dibuat!' }, { headers: NO_STORE })
}

export async function PATCH(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error

    let body: { id?: unknown; role?: unknown; password?: unknown }
    try {
        body = await request.json()
    } catch {
        return jsonError('Format data tidak valid.', 400)
    }

    const id = typeof body.id === 'string' ? body.id : ''
    const cleanRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : ''

    if (!UUID_RE.test(id)) {
        return jsonError('ID pengguna tidak valid', 400)
    }
    if (cleanRole && !ALLOWED_ROLES.has(cleanRole)) {
        return jsonError('Role tidak valid', 400)
    }
    if (cleanRole && id === auth.user.id && cleanRole !== 'superadmin') {
        return jsonError('Tidak dapat menurunkan role akun sendiri', 400)
    }

    const admin = getSupabaseAdmin()

    if (body.password) {
        if (!isValidPassword(body.password)) {
            return jsonError('Kata sandi harus 8-72 karakter', 400)
        }
        const { error: authError } = await admin.auth.admin.updateUserById(id, { password: body.password })
        if (authError) return serverError('update password', authError, 'Gagal memperbarui kata sandi.')
    }

    if (cleanRole) {
        const { error: profileError } = await admin
            .from('profiles')
            .update({ role: cleanRole })
            .eq('id', id)

        if (profileError) return serverError('update role', profileError, 'Gagal memperbarui role.')
    }

    return NextResponse.json({ success: true, message: 'Data akun berhasil diperbarui!' }, { headers: NO_STORE })
}

export async function DELETE(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error

    const id = new URL(request.url).searchParams.get('id') || ''

    if (!UUID_RE.test(id)) {
        return jsonError('ID pengguna tidak valid', 400)
    }
    if (id === auth.user.id) {
        return jsonError('Tidak dapat menghapus akun sendiri', 400)
    }

    const { error } = await getSupabaseAdmin().auth.admin.deleteUser(id)
    if (error) return serverError('delete user', error, 'Gagal menghapus akun.')

    return NextResponse.json({ success: true, message: 'Akun berhasil dihapus!' }, { headers: NO_STORE })
}
