import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { createClient as createServerSupabase } from '../../../lib/supabase/server'

const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
)

const ALLOWED_ROLES = new Set(['admin', 'superadmin'])

async function requireSuperAdmin() {
    const supabase = await createServerSupabase()
    const {
        data: { user },
        error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
        return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
    }

    const { data: profile, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (profileError || (profile?.role || '').trim().toLowerCase() !== 'superadmin') {
        return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
    }

    return { user }
}

export async function GET() {
    const auth = await requireSuperAdmin()
    if (auth.error) return auth.error

    try {
        const { data: users, error } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .order('email', { ascending: true })

        if (error) throw error
        return NextResponse.json({ users })
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 })
    }
}

export async function POST(request: Request) {
    const auth = await requireSuperAdmin()
    if (auth.error) return auth.error

    try {
        const { email, password, role } = await request.json()
        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
        const cleanRole = typeof role === 'string' ? role.trim().toLowerCase() : 'admin'

        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return NextResponse.json({ error: 'Format email tidak valid' }, { status: 400 })
        }
        if (typeof password !== 'string' || password.length < 8) {
            return NextResponse.json({ error: 'Kata sandi minimal 8 karakter' }, { status: 400 })
        }
        if (!ALLOWED_ROLES.has(cleanRole)) {
            return NextResponse.json({ error: 'Role tidak valid' }, { status: 400 })
        }

        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
            email: cleanEmail,
            password,
            email_confirm: true,
        })

        if (authError) throw authError

        const { error: profileError } = await supabaseAdmin
            .from('profiles')
            .update({ role: cleanRole })
            .eq('id', authData.user.id)

        if (profileError) throw profileError

        return NextResponse.json({ success: true, message: 'Akun berhasil dibuat!' })
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 400 })
    }
}

export async function PATCH(request: Request) {
    const auth = await requireSuperAdmin()
    if (auth.error) return auth.error

    try {
        const { id, role, password } = await request.json()
        const cleanRole = typeof role === 'string' ? role.trim().toLowerCase() : ''

        if (!id || typeof id !== 'string') {
            return NextResponse.json({ error: 'ID pengguna tidak valid' }, { status: 400 })
        }
        if (cleanRole && !ALLOWED_ROLES.has(cleanRole)) {
            return NextResponse.json({ error: 'Role tidak valid' }, { status: 400 })
        }

        if (password) {
            if (typeof password !== 'string' || password.length < 8) {
                return NextResponse.json({ error: 'Kata sandi minimal 8 karakter' }, { status: 400 })
            }
            const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, { password })
            if (authError) throw authError
        }

        if (cleanRole) {
            const { error: profileError } = await supabaseAdmin
                .from('profiles')
                .update({ role: cleanRole })
                .eq('id', id)

            if (profileError) throw profileError
        }

        return NextResponse.json({ success: true, message: 'Data akun berhasil diperbarui!' })
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 400 })
    }
}

export async function DELETE(request: Request) {
    const auth = await requireSuperAdmin()
    if (auth.error) return auth.error

    try {
        const { searchParams } = new URL(request.url)
        const id = searchParams.get('id')

        if (!id) throw new Error('ID Pengguna tidak ditemukan')
        if (id === auth.user.id) {
            return NextResponse.json({ error: 'Tidak dapat menghapus akun sendiri' }, { status: 400 })
        }

        const { error } = await supabaseAdmin.auth.admin.deleteUser(id)
        if (error) throw error

        return NextResponse.json({ success: true, message: 'Akun berhasil dihapus!' })
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 400 })
    }
}
