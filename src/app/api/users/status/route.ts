import { getSupabaseAdmin } from '../../../../lib/supabase/admin'
import {
    UUID_RE,
    auditedJson,
    jsonError,
    readTargetEmail,
    requireSuperAdmin,
    serverError,
    auditActor,
    writeAccountAudit,
} from '../../../../lib/apiAuth'

// Menonaktifkan akun = ban di Supabase Auth. Akun yang di-ban tidak bisa login, sesi yang
// berjalan ditolak oleh proxy (getUser gagal), dan RLS menolak aksesnya
// (migrasi 20261212000000_dashboard_role_respects_ban.sql).
const DEACTIVATED_BAN_DURATION = '876000h' // ±100 tahun = sampai diaktifkan kembali

export async function PATCH(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error
    const actor = auditActor(request, auth.user)
    const requestId = crypto.randomUUID()

    let body: { id?: unknown; is_active?: unknown }
    try {
        body = await request.json()
    } catch {
        return jsonError('Format data tidak valid.', 400)
    }

    const id = typeof body.id === 'string' ? body.id : ''
    // Tindakan hanya diketahui bila is_active berupa boolean; tanpa itu permintaan tidak dicatat.
    const action = typeof body.is_active === 'boolean' ? (body.is_active ? 'Akun Diaktifkan' : 'Akun Dinonaktifkan') : null
    if (!UUID_RE.test(id)) {
        if (action) await writeAccountAudit({ action, result: 'ditolak', actor, requestId, metadata: { kode_galat: 'id_tidak_valid' } })
        return jsonError('ID pengguna tidak valid', 400)
    }
    if (typeof body.is_active !== 'boolean' || !action) {
        return jsonError('Status tidak valid', 400)
    }
    if (id === auth.user.id) {
        await writeAccountAudit({ action, result: 'ditolak', actor, requestId, targetId: id, targetEmail: actor.email, metadata: { kode_galat: 'akun_sendiri' } })
        return jsonError('Tidak dapat menonaktifkan akun sendiri', 400)
    }

    const isActive = body.is_active
    const admin = getSupabaseAdmin()
    const targetEmail = await readTargetEmail(id)

    const { error: banError } = await admin.auth.admin.updateUserById(id, {
        ban_duration: isActive ? 'none' : DEACTIVATED_BAN_DURATION,
    })
    if (banError) {
        await writeAccountAudit({ action, result: 'gagal', actor, requestId, targetId: id, targetEmail, metadata: { kode_galat: 'auth_gagal' } })
        return serverError('update ban', banError, 'Gagal mengubah status akun.')
    }

    // Mirror ke profiles.is_active (tampilan). Kegagalan di sini tidak membatalkan ban,
    // misalnya jika kolom is_active belum ada.
    const { error: profileError } = await admin.from('profiles').update({ is_active: isActive }).eq('id', id)
    if (profileError) {
        console.error('[api/users/status] mirror profiles.is_active:', profileError.message)
    }

    const auditOk = await writeAccountAudit({ action, result: 'berhasil', actor, requestId, targetId: id, targetEmail })
    return auditedJson(
        {
            success: true,
            is_active: isActive,
            message: isActive ? 'Akun berhasil diaktifkan!' : 'Akun berhasil dinonaktifkan!',
        },
        auditOk,
        requestId
    )
}
