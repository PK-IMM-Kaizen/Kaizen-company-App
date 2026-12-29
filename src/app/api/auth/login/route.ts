import { NextResponse } from 'next/server'
import { createClient } from '../../../../lib/supabase/server'
import { getSupabaseAdmin } from '../../../../lib/supabase/admin'
import { normalizeRole } from '../../../../lib/roles'
import {
    DEVICE_COOKIE_NAME,
    DEVICE_COOKIE_OPTIONS,
    GUARD_COOKIE_NAME,
    GUARD_COOKIE_OPTIONS,
    checkIpBurstRateLimit,
    clearFailedAttempts,
    getClientIp,
    getLockoutStatus,
    isCredentialRejection,
    isTrustedDevice,
    recordFailedAttempt,
    signTrustedDevice,
    verifySameOrigin,
} from '../../../../lib/loginGuard'
import { rateLimitKey, sharedRateLimitHit, sharedRateLimitPeek, sharedRateLimitReset } from '../../../../lib/sharedRateLimit'

function sleepWithJitter(minMs = 350, maxMs = 550) {
    const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs
    return new Promise(resolve => setTimeout(resolve, delay))
}

// Batas kegagalan bersama lintas instance (O1, B1). Hanya login yang DITOLAK yang dihitung; login berhasil
// tidak menambah apa pun dan menghapus penghitung email. Jendela tetap 15 menit sejak kegagalan pertama.
// Per email berlaku lintas IP, kecuali dari perangkat tepercaya (lihat isTrustedDevice). Batas memori per
// instance (burst 12/menit, lockout 3x) tetap berlaku lebih dulu dan menjadi cadangan bila DB tidak tersedia.
const LOGIN_FAIL_WINDOW_SEC = 15 * 60
const LOGIN_FAIL_MAX_PER_EMAIL = 10
const LOGIN_FAIL_MAX_PER_IP = 30

// shortcut: cek (peek) lalu catat (hit) tidak atomik, jadi permintaan paralel bisa melewati batas sebanyak
// jumlah paralelnya; dibatasi burst 12/menit per IP. Ganti dengan satu RPC atomik bila itu tidak cukup.
async function recordSharedFailure(ipKey: string, emailKey: string | null) {
    await Promise.all([
        sharedRateLimitHit(getSupabaseAdmin, ipKey, LOGIN_FAIL_MAX_PER_IP, LOGIN_FAIL_WINDOW_SEC),
        emailKey ? sharedRateLimitHit(getSupabaseAdmin, emailKey, LOGIN_FAIL_MAX_PER_EMAIL, LOGIN_FAIL_WINDOW_SEC) : null,
    ])
}

function tooManyRequests(retryAfterSec: number) {
    return NextResponse.json(
        {
            error: 'Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba lagi.',
            locked: false,
            remainingSeconds: retryAfterSec,
        },
        {
            status: 429,
            headers: {
                'Retry-After': String(retryAfterSec),
                'Cache-Control': 'no-store',
            },
        }
    )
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
    if (burst.allowed && (await sharedRateLimitHit(getSupabaseAdmin, rateLimitKey('login-burst', ip), 12, 60)) === false) {
        return tooManyRequests(60)
    }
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
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, GUARD_COOKIE_OPTIONS)
        return res
    }

    const ipFailKey = rateLimitKey('login-fail-ip', ip)
    const emailFailKey = rawEmail ? rateLimitKey('login-fail-email', rawEmail) : null
    const trustedDevice = rawEmail ? isTrustedDevice(cookieHeader, rawEmail) : false
    const [ipOk, emailOk] = await Promise.all([
        sharedRateLimitPeek(getSupabaseAdmin, ipFailKey, LOGIN_FAIL_MAX_PER_IP, LOGIN_FAIL_WINDOW_SEC),
        emailFailKey && !trustedDevice
            ? sharedRateLimitPeek(getSupabaseAdmin, emailFailKey, LOGIN_FAIL_MAX_PER_EMAIL, LOGIN_FAIL_WINDOW_SEC)
            : null,
    ])
    if (ipOk === false || emailOk === false) {
        return tooManyRequests(LOGIN_FAIL_WINDOW_SEC)
    }

    // Perangkat tepercaya juga tidak terkena kunci email di memori (kunci IP dan cookie tetap berlaku),
    // agar 3 password salah dari orang lain tidak mengunci admin di perangkatnya sendiri.
    const currentLock = getLockoutStatus(ip, trustedDevice ? undefined : rawEmail, cookieHeader)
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
        // Email belum tentu valid, jadi hanya IP yang dihitung.
        await recordSharedFailure(ipFailKey, null)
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
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, GUARD_COOKIE_OPTIONS)
        return res
    }

    const supabase = await createClient()

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: rawEmail,
        password,
    })

    // Gangguan layanan (5xx, 429 Supabase, jaringan) bukan percobaan gagal: tidak dihitung dan tidak dicatat
    // sebagai "Login Gagal". Hanya status dan kode error yang ditulis ke log, tidak pernah password.
    if ((authError && !isCredentialRejection(authError)) || (!authError && !authData.user)) {
        console.error('[login] layanan autentikasi tidak tersedia:', authError?.status ?? 'tanpa user', authError?.code ?? '')
        return NextResponse.json(
            { error: 'Layanan login sedang bermasalah. Silakan coba lagi beberapa saat lagi.' },
            { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } }
        )
    }

    if (authError || !authData.user) {
        await sleepWithJitter()
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)
        await recordSharedFailure(ipFailKey, emailFailKey)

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
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, GUARD_COOKIE_OPTIONS)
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
        await recordSharedFailure(ipFailKey, emailFailKey)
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
        res.cookies.set(GUARD_COOKIE_NAME, failed.signedCookie, GUARD_COOKIE_OPTIONS)
        return res
    }

    clearFailedAttempts(ip, rawEmail)
    // Penghitung email dihapus; penghitung IP tidak, agar akun sendiri tidak bisa dipakai untuk mereset
    // batas IP sebelum menebak password akun lain.
    if (emailFailKey) await sharedRateLimitReset(getSupabaseAdmin, emailFailKey)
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
    res.cookies.set(DEVICE_COOKIE_NAME, signTrustedDevice(rawEmail), DEVICE_COOKIE_OPTIONS)
    return res
}
