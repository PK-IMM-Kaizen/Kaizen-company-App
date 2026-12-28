import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabase/admin'
import { DASHBOARD_ROLES } from '../../../lib/roles'
import { NO_STORE, UUID_RE, jsonError, requireSuperAdmin, serverError } from '../../../lib/apiAuth'

const ALLOWED_ROLES = new Set<string>(DASHBOARD_ROLES)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isValidPassword(password: unknown): password is string {
    return typeof password === 'string' && password.length >= 8 && password.length <= 72
}

// Source of truth for "aktif/nonaktif" is the Supabase Auth ban (banned_until),
// set by PATCH /api/users/status. profiles.is_active is only a mirror.
async function getBannedUserIds(): Promise<Set<string>> {
    const admin = getSupabaseAdmin()
    const banned = new Set<string>()
    const now = Date.now()
    for (let page = 1; page <= 50; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
        if (error) throw error
        for (const u of data.users) {
            if (u.banned_until && new Date(u.banned_until).getTime() > now) banned.add(u.id)
        }
        if (data.users.length < 1000) break
    }
    return banned
}

export async function GET(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: false })
    if (auth.error) return auth.error

    const { data: profiles, error } = await getSupabaseAdmin()
        .from('profiles')
        .select('*')
        .order('email', { ascending: true })

    if (error) return serverError('list users', error, 'Gagal memuat data pengguna.', 500)

    let banned: Set<string>
    try {
        banned = await getBannedUserIds()
    } catch (err) {
        return serverError('list auth users', err, 'Gagal memuat status akun.', 500)
    }

    const users = (profiles || []).map((p: { id: string }) => ({ ...p, is_active: !banned.has(p.id) }))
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

    // upsert, not update: if no trigger created the profiles row, update would touch 0 rows silently.
    const { data: profile, error: profileError } = await admin
        .from('profiles')
        .upsert({ id: authData.user.id, email: cleanEmail, role: cleanRole }, { onConflict: 'id' })
        .select('role')
        .maybeSingle()

    if (profileError || profile?.role !== cleanRole) {
        // Undo the Auth account so no login exists without a known role; the admin can retry.
        const { error: rollbackError } = await admin.auth.admin.deleteUser(authData.user.id)
        if (rollbackError) console.error('[api/users] rollback create user:', rollbackError.message)
        return serverError(
            'set role',
            profileError ?? new Error(`role tersimpan "${profile?.role ?? '<none>'}"`),
            rollbackError
                ? 'Role gagal disimpan dan akun Auth tidak bisa dibatalkan. Hapus akun ini secara manual.'
                : 'Role gagal disimpan, akun dibatalkan. Silakan coba lagi.',
            500
        )
    }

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
        const { data: updated, error: profileError } = await admin
            .from('profiles')
            .update({ role: cleanRole })
            .eq('id', id)
            .select('id')

        if (profileError) return serverError('update role', profileError, 'Gagal memperbarui role.')
        if (!updated?.length) return jsonError('Profil akun tidak ditemukan.', 404)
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
