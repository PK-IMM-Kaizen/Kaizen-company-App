import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabase/admin'
import { NO_STORE, UUID_RE, jsonError, requireSuperAdmin, serverError } from '../../../../lib/apiAuth'

// Menonaktifkan akun = ban di Supabase Auth. Akun yang di-ban tidak bisa login, sesi yang
// berjalan ditolak oleh proxy (getUser gagal), dan RLS menolak aksesnya
// (migrasi 20261212000000_dashboard_role_respects_ban.sql).
const DEACTIVATED_BAN_DURATION = '876000h' // ±100 tahun = sampai diaktifkan kembali

export async function PATCH(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: true })
    if (auth.error) return auth.error

    let body: { id?: unknown; is_active?: unknown }
    try {
        body = await request.json()
    } catch {
        return jsonError('Format data tidak valid.', 400)
    }

    const id = typeof body.id === 'string' ? body.id : ''
    if (!UUID_RE.test(id)) {
        return jsonError('ID pengguna tidak valid', 400)
    }
    if (typeof body.is_active !== 'boolean') {
        return jsonError('Status tidak valid', 400)
    }
    if (id === auth.user.id) {
        return jsonError('Tidak dapat menonaktifkan akun sendiri', 400)
    }

    const isActive = body.is_active
    const admin = getSupabaseAdmin()

    const { error: banError } = await admin.auth.admin.updateUserById(id, {
        ban_duration: isActive ? 'none' : DEACTIVATED_BAN_DURATION,
    })
    if (banError) {
        return serverError('update ban', banError, 'Gagal mengubah status akun.')
    }

    // Mirror ke profiles.is_active (tampilan). Kegagalan di sini tidak membatalkan ban,
    // misalnya jika kolom is_active belum ada.
    const { error: profileError } = await admin.from('profiles').update({ is_active: isActive }).eq('id', id)
    if (profileError) {
        console.error('[api/users/status] mirror profiles.is_active:', profileError.message)
    }

    return NextResponse.json(
        {
            success: true,
            is_active: isActive,
            message: isActive ? 'Akun berhasil diaktifkan!' : 'Akun berhasil dinonaktifkan!',
        },
        { headers: NO_STORE }
    )
}
