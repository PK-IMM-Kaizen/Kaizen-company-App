import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabase/admin'
import { DASHBOARD_ROLES } from '../../../lib/roles'
import {
    NO_STORE,
    UUID_RE,
    auditedJson,
    jsonError,
    readTargetEmail,
    requireSuperAdmin,
    serverError,
    auditActor,
    writeAccountAudit,
} from '../../../lib/apiAuth'
import type { AccountAuditAction } from '../../../lib/accountAudit'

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
    const actor = auditActor(request, auth.user)
    const requestId = crypto.randomUUID()
    const audit = (result: 'berhasil' | 'gagal' | 'ditolak', extra: { targetId?: string; targetEmail?: string | null; metadata?: Record<string, unknown> }) =>
        writeAccountAudit({ action: 'Akun Dibuat', result, actor, requestId, ...extra })

    let body: { email?: unknown; password?: unknown; role?: unknown }
    try {
        body = await request.json()
    } catch {
        await audit('ditolak', { metadata: { kode_galat: 'format_tidak_valid' } })
        return jsonError('Format data tidak valid.', 400)
    }

    const cleanEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const cleanRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'admin'

    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
        await audit('ditolak', { metadata: { kode_galat: 'email_tidak_valid' } })
        return jsonError('Format email tidak valid', 400)
    }
    if (!isValidPassword(body.password)) {
        await audit('ditolak', { targetEmail: cleanEmail, metadata: { kode_galat: 'kata_sandi_tidak_valid' } })
        return jsonError('Kata sandi harus 8-72 karakter', 400)
    }
    if (!ALLOWED_ROLES.has(cleanRole)) {
        await audit('ditolak', { targetEmail: cleanEmail, metadata: { kode_galat: 'role_tidak_valid' } })
        return jsonError('Role tidak valid', 400)
    }

    const admin = getSupabaseAdmin()
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
        email: cleanEmail,
        password: body.password,
        email_confirm: true,
    })

    if (authError || !authData.user) {
        await audit('gagal', { targetEmail: cleanEmail, metadata: { role: cleanRole, kode_galat: 'auth_gagal' } })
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
        await audit('gagal', {
            targetId: authData.user.id,
            targetEmail: cleanEmail,
            metadata: { role: cleanRole, kode_galat: 'role_gagal_disimpan', rollback_berhasil: !rollbackError },
        })
        return serverError(
            'set role',
            profileError ?? new Error(`role tersimpan "${profile?.role ?? '<none>'}"`),
            rollbackError
                ? 'Role gagal disimpan dan akun Auth tidak bisa dibatalkan. Hapus akun ini secara manual.'
                : 'Role gagal disimpan, akun dibatalkan. Silakan coba lagi.',
            500
        )
    }

    const auditOk = await audit('berhasil', { targetId: authData.user.id, targetEmail: cleanEmail, metadata: { role: cleanRole } })
    return auditedJson({ success: true, message: 'Akun berhasil dibuat!' }, auditOk, requestId)
}

export async function PATCH(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error
    const actor = auditActor(request, auth.user)
    const requestId = crypto.randomUUID()

    let body: { id?: unknown; role?: unknown; password?: unknown }
    try {
        body = await request.json()
    } catch {
        // Tanpa body yang terbaca, tindakan yang dimaksud tidak diketahui: tidak dicatat.
        return jsonError('Format data tidak valid.', 400)
    }

    const id = typeof body.id === 'string' ? body.id : ''
    const cleanRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : ''
    const intended: AccountAuditAction[] = []
    if (body.password) intended.push('Kata Sandi Diganti')
    if (cleanRole) intended.push('Role Diubah')

    const reject = async (actions: AccountAuditAction[], kode: string, message: string, targetId?: string) => {
        for (const action of actions) {
            await writeAccountAudit({ action, result: 'ditolak', actor, requestId, targetId, metadata: { kode_galat: kode } })
        }
        return jsonError(message, 400)
    }

    if (!UUID_RE.test(id)) {
        return reject(intended, 'id_tidak_valid', 'ID pengguna tidak valid')
    }
    if (cleanRole && !ALLOWED_ROLES.has(cleanRole)) {
        return reject(['Role Diubah'], 'role_tidak_valid', 'Role tidak valid', id)
    }
    if (cleanRole && id === auth.user.id && cleanRole !== 'superadmin') {
        return reject(['Role Diubah'], 'akun_sendiri', 'Tidak dapat menurunkan role akun sendiri', id)
    }
    if (body.password && !isValidPassword(body.password)) {
        return reject(['Kata Sandi Diganti'], 'kata_sandi_tidak_valid', 'Kata sandi harus 8-72 karakter', id)
    }

    // Sudah divalidasi di atas: bila ada, panjangnya 8-72.
    const newPassword = isValidPassword(body.password) ? body.password : null
    const admin = getSupabaseAdmin()
    let auditOk = true
    const targetEmail = intended.length ? await readTargetEmail(id) : null

    if (newPassword) {
        const { error: authError } = await admin.auth.admin.updateUserById(id, { password: newPassword })
        if (authError) {
            await writeAccountAudit({ action: 'Kata Sandi Diganti', result: 'gagal', actor, requestId, targetId: id, targetEmail, metadata: { kode_galat: 'auth_gagal' } })
            return serverError('update password', authError, 'Gagal memperbarui kata sandi.')
        }
        // Hanya penanda bahwa kata sandi diganti; nilainya tidak pernah dicatat.
        auditOk = (await writeAccountAudit({ action: 'Kata Sandi Diganti', result: 'berhasil', actor, requestId, targetId: id, targetEmail, metadata: { kata_sandi_diubah: true } })) && auditOk
    }

    if (cleanRole) {
        // Form edit selalu mengirim role; hanya perubahan nyata yang dicatat sebagai "Role Diubah".
        const { data: before } = await admin.from('profiles').select('role').eq('id', id).maybeSingle()
        const oldRole = typeof before?.role === 'string' ? before.role : null
        const changed = oldRole !== cleanRole
        const roleMeta = { role_lama: oldRole ?? undefined, role_baru: cleanRole }

        const { data: updated, error: profileError } = await admin
            .from('profiles')
            .update({ role: cleanRole })
            .eq('id', id)
            .select('id')

        if (profileError || !updated?.length) {
            if (changed) {
                await writeAccountAudit({
                    action: 'Role Diubah', result: 'gagal', actor, requestId, targetId: id, targetEmail,
                    metadata: { ...roleMeta, kode_galat: profileError ? 'db_gagal' : 'profil_tidak_ditemukan' },
                })
            }
            if (profileError) return serverError('update role', profileError, 'Gagal memperbarui role.')
            return jsonError('Profil akun tidak ditemukan.', 404)
        }
        if (changed) {
            auditOk = (await writeAccountAudit({ action: 'Role Diubah', result: 'berhasil', actor, requestId, targetId: id, targetEmail, metadata: roleMeta })) && auditOk
        }
    }

    return auditedJson({ success: true, message: 'Data akun berhasil diperbarui!' }, auditOk, requestId)
}

export async function DELETE(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error
    const actor = auditActor(request, auth.user)
    const requestId = crypto.randomUUID()

    const id = new URL(request.url).searchParams.get('id') || ''
    if (!UUID_RE.test(id)) {
        await writeAccountAudit({ action: 'Akun Dihapus', result: 'ditolak', actor, requestId, metadata: { kode_galat: 'id_tidak_valid' } })
        return jsonError('ID pengguna tidak valid', 400)
    }
    if (id === auth.user.id) {
        await writeAccountAudit({ action: 'Akun Dihapus', result: 'ditolak', actor, requestId, targetId: id, targetEmail: actor.email, metadata: { kode_galat: 'akun_sendiri' } })
        return jsonError('Tidak dapat menghapus akun sendiri', 400)
    }

    // Dibaca sebelum penghapusan: setelah akun hilang, emailnya tidak bisa dicari lagi.
    const targetEmail = await readTargetEmail(id)

    const { error } = await getSupabaseAdmin().auth.admin.deleteUser(id)
    if (error) {
        await writeAccountAudit({ action: 'Akun Dihapus', result: 'gagal', actor, requestId, targetId: id, targetEmail, metadata: { kode_galat: 'auth_gagal' } })
        return serverError('delete user', error, 'Gagal menghapus akun.')
    }

    const auditOk = await writeAccountAudit({ action: 'Akun Dihapus', result: 'berhasil', actor, requestId, targetId: id, targetEmail })
    return auditedJson({ success: true, message: 'Akun berhasil dihapus!' }, auditOk, requestId)
}
