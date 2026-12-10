import { NextResponse } from 'next/server'
import { createClient } from '../../../../lib/supabase/server'
import { getSupabaseAdmin } from '../../../../lib/supabase/admin'
import { normalizeRole } from '../../../../lib/roles'
import {
    GUARD_COOKIE_NAME,
    LOCKOUT_DURATION_MS,
    checkIpBurstRateLimit,
    clearFailedAttempts,
    getClientIp,
    getLockoutStatus,
    recordFailedAttempt,
    verifySameOrigin,
} from '../../../../lib/loginGuard'

function sleepWithJitter(minMs = 350, maxMs = 550) {
    const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs
    return new Promise(resolve => setTimeout(resolve, delay))
}

// Written with the service-role client so the anon role needs no INSERT grant on system_logs.
async function writeAuthLog(
    userEmail: string,
    action: 'Login Berhasil' | 'Login Gagal' | 'Login Diblokir',
    details: string
) {
    try {
        await getSupabaseAdmin().from('system_logs').insert([
            {
                admin_name: userEmail || 'Unknown',
                user_email: userEmail || 'Unknown',
                action,
                target: 'Dashboard Panel',
                type: 'users',
                module: 'Autentikasi',
                details,
            },
        ])
    } catch (err) {
        console.error('Gagal mencatat log autentikasi:', err)
    }
}

export async function GET(request: Request) {
    const ip = getClientIp(request)
    const cookieHeader = request.headers.get('cookie')
    const status = getLockoutStatus(ip, undefined, cookieHeader)

    return NextResponse.json(status, {
        headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
    })
}

export async function POST(request: Request) {
    if (!verifySameOrigin(request)) {
        return NextResponse.json(
            { error: 'Permintaan tidak diizinkan.' },
            { status: 403 }
        )
    }

    const ip = getClientIp(request)
    const userAgent = (request.headers.get('user-agent') || 'Unknown').slice(0, 160)
    const cookieHeader = request.headers.get('cookie')

    const burst = checkIpBurstRateLimit(ip)
    if (!burst.allowed) {
        return NextResponse.json(
            {
                error: 'Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba lagi.',
                locked: false,
                remainingSeconds: burst.retryAfterSec,
            },
            {
                status: 429,
                headers: {
                    'Retry-After': String(burst.retryAfterSec),
                    'Cache-Control': 'no-store',
                },
            }
        )
    }

    let body: { email?: unknown; password?: unknown; website?: unknown }
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 })
    }

    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const honeypot = typeof body.website === 'string' ? body.website.trim() : ''

    if (honeypot) {
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)
        await sleepWithJitter()
        const res = NextResponse.json(
            {
                error: 'Permintaan tidak valid.',
                locked: failed.locked,
                remainingSeconds: failed.remainingSeconds,
                attemptsLeft: failed.attemptsLeft,
            },
            { status: 400, headers: { 'Cache-Control': 'no-store' } }
        )
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: Math.ceil(LOCKOUT_DURATION_MS / 1000) * 2,
        })
        return res
    }

    const currentLock = getLockoutStatus(ip, rawEmail, cookieHeader)
    if (currentLock.locked) {
        return NextResponse.json(
            {
                error: 'Akses login diblokir sementara selama 5 menit karena terlalu banyak percobaan gagal.',
                locked: true,
                remainingSeconds: currentLock.remainingSeconds,
                attemptsLeft: 0,
                maxAttempts: currentLock.maxAttempts,
            },
            {
                status: 429,
                headers: {
                    'Retry-After': String(currentLock.remainingSeconds),
                    'Cache-Control': 'no-store',
                },
            }
        )
    }

    if (!rawEmail || !password || rawEmail.length > 254 || password.length > 256 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        await sleepWithJitter()
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)
        const res = NextResponse.json(
            {
                error: failed.locked
                    ? 'Akses login diblokir sementara selama 5 menit karena 3x percobaan login gagal.'
                    : 'Format email atau kata sandi tidak valid.',
                locked: failed.locked,
                remainingSeconds: failed.remainingSeconds,
                attemptsLeft: failed.attemptsLeft,
                maxAttempts: failed.maxAttempts,
            },
            {
                status: failed.locked ? 429 : 400,
                headers: {
                    'Cache-Control': 'no-store',
                    ...(failed.locked ? { 'Retry-After': String(failed.remainingSeconds) } : {}),
                },
            }
        )
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: Math.ceil(LOCKOUT_DURATION_MS / 1000) * 2,
        })
        return res
    }

    const supabase = await createClient()

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: rawEmail,
        password,
    })

    if (authError || !authData.user) {
        await sleepWithJitter()
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)

        await writeAuthLog(
            rawEmail,
            failed.locked ? 'Login Diblokir' : 'Login Gagal',
            failed.locked
                ? `Akses login diblokir 5 menit setelah 3x gagal (IP: ${ip}, UA: ${userAgent})`
                : `Gagal login percobaan ke-${failed.attemptsUsed}/3 (IP: ${ip}, UA: ${userAgent})`
        )

        const res = NextResponse.json(
            {
                error: failed.locked
                    ? 'Percobaan login salah 3x. Akses login diblokir sementara selama 5 menit.'
                    : 'Email atau kata sandi tidak valid.',
                locked: failed.locked,
                remainingSeconds: failed.remainingSeconds,
                attemptsLeft: failed.attemptsLeft,
                maxAttempts: failed.maxAttempts,
            },
            {
                status: failed.locked ? 429 : 401,
                headers: {
                    'Cache-Control': 'no-store',
                    ...(failed.locked ? { 'Retry-After': String(failed.remainingSeconds) } : {}),
                },
            }
        )
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: Math.ceil(LOCKOUT_DURATION_MS / 1000) * 2,
        })
        return res
    }

    const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', authData.user.id)
        .single()

    if (profileError && profileError.code !== 'PGRST116') {
        console.error('Gagal mengambil profil:', profileError)
    }

    // Public sign-up is enabled on the Supabase project, so a valid password alone is not
    // enough: only accounts with a dashboard role in public.profiles may sign in here.
    const userRole = normalizeRole(profileData?.role)
    if (!userRole) {
        await supabase.auth.signOut()
        await sleepWithJitter()
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)
        await writeAuthLog(
            rawEmail,
            'Login Gagal',
            `Login ditolak: akun tidak memiliki role dashboard (IP: ${ip}, UA: ${userAgent})`
        )
        const res = NextResponse.json(
            {
                error: 'Email atau kata sandi tidak valid.',
                locked: failed.locked,
                remainingSeconds: failed.remainingSeconds,
                attemptsLeft: failed.attemptsLeft,
                maxAttempts: failed.maxAttempts,
            },
            { status: failed.locked ? 429 : 401, headers: { 'Cache-Control': 'no-store' } }
        )
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: Math.ceil(LOCKOUT_DURATION_MS / 1000) * 2,
        })
        return res
    }

    clearFailedAttempts(ip, rawEmail)
    await writeAuthLog(
        rawEmail,
        'Login Berhasil',
        `Pengurus berhasil masuk dashboard dengan role: ${userRole} (IP: ${ip})`
    )

    const res = NextResponse.json(
        {
            success: true,
            role: userRole,
        },
        {
            headers: {
                'Cache-Control': 'no-store, no-cache, must-revalidate',
            },
        }
    )
    res.cookies.delete(GUARD_COOKIE_NAME)
    return res
}
