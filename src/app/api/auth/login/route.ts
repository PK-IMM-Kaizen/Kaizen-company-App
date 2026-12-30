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
import {
    rateLimitKey,
    sharedRateLimitHit,
    sharedRateLimitReserve,
    sharedRateLimitReset,
    sharedRateLimitSettle,
} from '../../../../lib/sharedRateLimit'
import { auditSourceFrom, describeSource } from '../../../../lib/auditSource'

function sleepWithJitter(minMs = 350, maxMs = 550) {
    const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs
    return new Promise(resolve => setTimeout(resolve, delay))
}

// Batas kegagalan bersama lintas instance (O1, B1, M1). Hanya login yang DITOLAK yang dihitung; login berhasil
// tidak menambah apa pun dan menghapus penghitung email. Jendela tetap 15 menit sejak kegagalan pertama.
// Setiap percobaan memesan slot IP + email secara atomik sebelum autentikasi (rate_limit_reserve), sehingga
// permintaan paralel tidak bisa melewati batas; slot dikembalikan bila berhasil atau layanan bermasalah.
// Per email berlaku lintas IP, kecuali dari perangkat tepercaya (lihat isTrustedDevice). Batas memori per
// instance (burst 12/menit, lockout 3x) tetap berlaku lebih dulu dan menjadi cadangan bila DB tidak tersedia.
const LOGIN_FAIL_WINDOW_SEC = 15 * 60
const LOGIN_FAIL_MAX_PER_EMAIL = 10
const LOGIN_FAIL_MAX_PER_IP = 30
// Auth yang menggantung dianggap gangguan layanan: slot dikembalikan dan pengguna mendapat 503.
const AUTH_TIMEOUT_MS = 10_000

type AuthOutcome = {
    user: { id: string } | null
    error: { status?: number; code?: string } | null
}

async function signInWithTimeout(
    supabase: Awaited<ReturnType<typeof createClient>>,
    email: string,
    password: string
): Promise<AuthOutcome> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<AuthOutcome>(resolve => {
        timer = setTimeout(() => resolve({ user: null, error: { status: 0, code: 'timeout' } }), AUTH_TIMEOUT_MS)
    })
    try {
        return await Promise.race([
            supabase.auth
                .signInWithPassword({ email, password })
                .then(({ data, error }) => ({ user: data.user, error })),
            timeout,
        ])
    } catch {
        return { user: null, error: { status: 0, code: 'exception' } }
    } finally {
        clearTimeout(timer)
    }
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
    // Log hanya menyimpan HMAC IP dan ringkasan perangkat, bukan IP atau user-agent mentah.
    const source = describeSource(auditSourceFrom(ip, request.headers.get('user-agent')))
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

    const formatOk =
        Boolean(rawEmail && password) &&
        rawEmail.length <= 254 &&
        password.length <= 256 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
    const ipFailKey = rateLimitKey('login-fail-ip', ip)
    // Email berformat salah tidak dihitung (hanya IP), karena nilainya belum tentu alamat sungguhan.
    const emailFailKey = formatOk ? rateLimitKey('login-fail-email', rawEmail) : null
    const trustedDevice = formatOk && isTrustedDevice(cookieHeader, rawEmail)
    const reservation = await sharedRateLimitReserve(
        getSupabaseAdmin,
        ipFailKey,
        LOGIN_FAIL_MAX_PER_IP,
        trustedDevice ? null : emailFailKey,
        LOGIN_FAIL_MAX_PER_EMAIL,
        LOGIN_FAIL_WINDOW_SEC
    )
    if (reservation === 'blocked') {
        return tooManyRequests(LOGIN_FAIL_WINDOW_SEC)
    }
    const releaseSlot = () => sharedRateLimitSettle(getSupabaseAdmin, reservation, 'release')
    // Perangkat tepercaya tidak memesan slot email, tetapi kegagalannya tetap dicatat pada email itu.
    const commitFailure = () =>
        Promise.all([
            sharedRateLimitSettle(getSupabaseAdmin, reservation, 'commit'),
            trustedDevice && emailFailKey
                ? sharedRateLimitHit(getSupabaseAdmin, emailFailKey, LOGIN_FAIL_MAX_PER_EMAIL, LOGIN_FAIL_WINDOW_SEC)
                : null,
        ])

    // Perangkat tepercaya juga tidak terkena kunci email di memori (kunci IP dan cookie tetap berlaku),
    // agar 3 password salah dari orang lain tidak mengunci admin di perangkatnya sendiri.
    const currentLock = getLockoutStatus(ip, trustedDevice ? undefined : rawEmail, cookieHeader)
    if (currentLock.locked) {
        await releaseSlot()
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

    if (!formatOk) {
        await sleepWithJitter()
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)
        await commitFailure()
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

    const { user: authUser, error: authError } = await signInWithTimeout(supabase, rawEmail, password)

    // Gangguan layanan (5xx, 429 Supabase, jaringan, timeout) bukan percobaan gagal: slot dikembalikan dan tidak
    // dicatat sebagai "Login Gagal". Hanya status dan kode error yang ditulis ke log, tidak pernah password.
    if ((authError && !isCredentialRejection(authError)) || (!authError && !authUser)) {
        await releaseSlot()
        console.error('[login] layanan autentikasi tidak tersedia:', authError?.status ?? 'tanpa user', authError?.code ?? '')
        return NextResponse.json(
            { error: 'Layanan login sedang bermasalah. Silakan coba lagi beberapa saat lagi.' },
            { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } }
        )
    }

    if (authError || !authUser) {
        await sleepWithJitter()
        const failed = recordFailedAttempt(ip, rawEmail, cookieHeader)
        await commitFailure()

        await writeAuthLog(
            rawEmail,
            failed.locked ? 'Login Diblokir' : 'Login Gagal',
            failed.locked
                ? `Akses login diblokir 5 menit setelah 3x gagal (${source})`
                : `Gagal login percobaan ke-${failed.attemptsUsed}/3 (${source})`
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
        .eq('id', authUser.id)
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
        await commitFailure()
        await writeAuthLog(
            rawEmail,
            'Login Gagal',
            `Login ditolak: akun tidak memiliki role dashboard (${source})`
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
    // Slot percobaan ini dikembalikan dan penghitung email dihapus. Kegagalan IP sebelumnya tidak dihapus,
    // agar akun sendiri tidak bisa dipakai untuk mereset batas IP sebelum menebak password akun lain.
    await releaseSlot()
    if (emailFailKey) await sharedRateLimitReset(getSupabaseAdmin, emailFailKey)
    await writeAuthLog(
        rawEmail,
        'Login Berhasil',
        `Pengurus berhasil masuk dashboard dengan role: ${userRole} (${source})`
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
