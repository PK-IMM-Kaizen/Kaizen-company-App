import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isSuperadminOnlyPath, normalizeRole } from './lib/roles'
import { isAdminPageBlocked, mergeWebSettings } from './lib/webSettings'

// Defense in depth only: the dashboard pages talk to Supabase directly from the browser,
// so the authoritative access control is the Row Level Security in supabase/migrations.
export async function proxy(request: NextRequest) {
    const response = NextResponse.next({
        request: {
            headers: request.headers,
        },
    })

    const pathname = request.nextUrl.pathname

    if (pathname.startsWith('/dashboard') || pathname.startsWith('/login')) {
        response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    }

    if (pathname.startsWith('/dashboard')) {
        const loginUrl = new URL('/login', request.url)
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

        // Fail closed: never serve the dashboard when auth cannot be checked.
        if (!supabaseUrl || !supabaseKey) {
            return NextResponse.redirect(loginUrl)
        }

        const supabase = createServerClient(supabaseUrl, supabaseKey, {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value, options }) => {
                        request.cookies.set(name, value)
                        response.cookies.set(name, value, options)
                    })
                },
            },
        })

        const {
            data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
            return NextResponse.redirect(loginUrl)
        }

        // A valid Supabase session is not enough: public sign-up is enabled on the project,
        // so the account must also hold a dashboard role in public.profiles.
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .maybeSingle()

        const role = normalizeRole(profile?.role)
        if (!role) {
            return NextResponse.redirect(loginUrl)
        }

        if (role !== 'superadmin' && isSuperadminOnlyPath(pathname)) {
            return NextResponse.redirect(new URL('/dashboard', request.url))
        }

        // "Akses Role Admin" dulu hanya menyembunyikan menu. /dashboard sendiri tidak dialihkan
        // (mencegah loop); layout menampilkan layar akses ditolak untuknya.
        if (role === 'admin' && pathname !== '/dashboard') {
            const { data: setting } = await supabase
                .from('site_settings')
                .select('value')
                .eq('key', 'web_settings')
                .maybeSingle()
            if (isAdminPageBlocked(pathname, mergeWebSettings(setting?.value))) {
                return NextResponse.redirect(new URL('/dashboard', request.url))
            }
        }
    }

    return response
}

export const config = {
    matcher: ['/dashboard/:path*', '/login'],
}
