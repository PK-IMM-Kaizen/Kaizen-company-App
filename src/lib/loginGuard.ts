import crypto from 'node:crypto'

export const MAX_LOGIN_ATTEMPTS = 3
export const LOCKOUT_DURATION_MS = 5 * 60 * 1000
export const RATE_LIMIT_WINDOW_MS = 60 * 1000
export const MAX_REQUESTS_PER_MINUTE = 12
export const GUARD_COOKIE_NAME = 'kaizen_login_guard'

// One place for the guard cookie options, so every failed-login branch sets the same cookie.
export const GUARD_COOKIE_OPTIONS = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.ceil(LOCKOUT_DURATION_MS / 1000) * 2,
}

type AttemptRecord = {
    count: number
    lockedUntil: number
    lastAttemptAt: number
}

type BurstRecord = {
    count: number
    resetAt: number
}

type CookieGuardPayload = {
    c: number
    l: number
    exp: number
}

const globalForGuard = globalThis as unknown as {
    __kaizenLoginAttempts?: Map<string, AttemptRecord>
    __kaizenBurstLimits?: Map<string, BurstRecord>
}

const attemptStore = globalForGuard.__kaizenLoginAttempts ?? new Map<string, AttemptRecord>()
const burstStore = globalForGuard.__kaizenBurstLimits ?? new Map<string, BurstRecord>()

if (!globalForGuard.__kaizenLoginAttempts) {
    globalForGuard.__kaizenLoginAttempts = attemptStore
}
if (!globalForGuard.__kaizenBurstLimits) {
    globalForGuard.__kaizenBurstLimits = burstStore
}

// Never fall back to a public value (anon key), a hard-coded string, or another credential such
// as the service role key (one leak or rotation would then hit both). Without LOGIN_GUARD_SECRET,
// use a random per-instance key: guard cookies stop validating across instances, which only
// weakens the lockout, never bypasses auth. DAD tickets refuse to use it in production
// (see isGuardSecretConfigured).
const ephemeralGuardSecret = crypto.randomBytes(32).toString('hex')
let warnedMissingSecret = false

export function isGuardSecretConfigured(): boolean {
    return Boolean(process.env.LOGIN_GUARD_SECRET)
}

function getGuardSecret(): string {
    const secret = process.env.LOGIN_GUARD_SECRET
    if (secret) return secret
    if (process.env.NODE_ENV === 'production' && !warnedMissingSecret) {
        warnedMissingSecret = true
        console.error('[loginGuard] LOGIN_GUARD_SECRET belum diset: memakai secret sementara per instance; lockout lewat cookie melemah.')
    }
    return ephemeralGuardSecret
}

// HMAC-signed, expiring JSON token ("<base64url payload>.<base64url sig>"). Used for the login
// guard cookie and the DAD registration ticket. The payload is readable, never put secrets in it.
export function signToken(payload: { exp: number; [key: string]: unknown }): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
    const sig = crypto.createHmac('sha256', getGuardSecret()).update(encoded).digest('base64url')
    return `${encoded}.${sig}`
}

// Returns the payload only when the signature matches and exp has not passed.
export function verifyToken(raw?: string | null): Record<string, unknown> | null {
    if (!raw) return null
    const parts = raw.split('.')
    if (parts.length !== 2) return null
    const [encoded, sig] = parts
    if (!encoded || !sig) return null

    const expectedSig = crypto.createHmac('sha256', getGuardSecret()).update(encoded).digest('base64url')
    const sigBuf = Buffer.from(sig)
    const expectedBuf = Buffer.from(expectedSig)
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null
    }

    try {
        const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
        if (!parsed || typeof parsed !== 'object' || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
            return null
        }
        return parsed as Record<string, unknown>
    } catch {
        return null
    }
}

function signPayload(payload: CookieGuardPayload): string {
    return signToken(payload)
}

function verifyPayload(rawCookie?: string | null): CookieGuardPayload | null {
    const parsed = verifyToken(rawCookie)
    if (!parsed || typeof parsed.c !== 'number' || typeof parsed.l !== 'number') return null
    return parsed as CookieGuardPayload
}

// Perangkat tepercaya (B1): setelah login berhasil, browser menerima token HMAC yang terikat ke hash
// email. Batas kegagalan per email (lintas IP) tidak berlaku untuk perangkat ini, sehingga orang lain
// yang mengirim password salah untuk email admin tidak bisa mengunci admin di perangkatnya sendiri.
// Batas per IP dan lockout 3x tetap berlaku. Tanpa LOGIN_GUARD_SECRET token hanya sah di instance
// yang sama, jadi fallback-nya adalah batas per email biasa (lebih ketat, bukan lebih longgar).
export const DEVICE_COOKIE_NAME = 'kaizen_login_device'
export const DEVICE_TRUST_MS = 30 * 24 * 60 * 60 * 1000
export const DEVICE_COOKIE_OPTIONS = {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth/login',
    maxAge: DEVICE_TRUST_MS / 1000,
}

function emailTag(email: string): string {
    return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)
}

export function signTrustedDevice(email: string): string {
    return signToken({ p: 'login-device', e: emailTag(email), exp: Date.now() + DEVICE_TRUST_MS })
}

export function isTrustedDevice(cookieHeader: string | null | undefined, email: string): boolean {
    if (!email) return false
    const token = verifyToken(extractCookieValue(cookieHeader, DEVICE_COOKIE_NAME))
    return Boolean(token && token.p === 'login-device' && token.e === emailTag(email))
}

// Supabase Auth menolak kredensial (400 invalid_credentials; 4xx lain seperti email belum dikonfirmasi):
// kegagalan login yang dihitung. 429 (batas Supabase sendiri), 5xx, dan error jaringan (status 0 atau
// tanpa status) adalah gangguan layanan: tidak dihitung, agar gangguan tidak mengunci admin.
export function isCredentialRejection(error: { status?: unknown } | null | undefined): boolean {
    const status = error?.status
    return typeof status === 'number' && status >= 400 && status < 500 && status !== 429
}

export function extractCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
    if (!cookieHeader) return null
    const pairs = cookieHeader.split(';')
    for (const pair of pairs) {
        const idx = pair.indexOf('=')
        if (idx === -1) continue
        const key = pair.slice(0, idx).trim()
        if (key === name) {
            return decodeURIComponent(pair.slice(idx + 1).trim())
        }
    }
    return null
}

// On Vercel, x-forwarded-for and x-real-ip are set by the platform and a client-sent value is
// overwritten, so the first entry is the real client IP. shortcut: behind another proxy that
// appends instead of overwriting, these headers are spoofable; trust only that proxy's header then.
export function getClientIp(request: Request): string {
    const xff = request.headers.get('x-forwarded-for')
    if (xff) {
        const first = xff.split(',')[0]?.trim()
        if (first) return first
    }
    const realIp = request.headers.get('x-real-ip')?.trim()
    if (realIp) return realIp
    return 'unknown'
}

export function verifySameOrigin(request: Request): boolean {
    const host = request.headers.get('host')
    if (!host) return true

    const origin = request.headers.get('origin')
    const referer = request.headers.get('referer')

    const matchesHost = (urlStr: string): boolean => {
        try {
            const parsed = new URL(urlStr)
            return parsed.host === host
        } catch {
            return false
        }
    }

    if (origin) return matchesHost(origin)
    if (referer) return matchesHost(referer)
    return true
}

function cleanupExpiredStores(now: number) {
    if (attemptStore.size > 500) {
        for (const [k, v] of attemptStore.entries()) {
            const expiredLock = v.lockedUntil > 0 && now > v.lockedUntil
            const staleAttempt = v.lockedUntil === 0 && now - v.lastAttemptAt > LOCKOUT_DURATION_MS * 2
            if (expiredLock || staleAttempt) {
                attemptStore.delete(k)
            }
        }
    }
    if (burstStore.size > 500) {
        for (const [k, v] of burstStore.entries()) {
            if (now > v.resetAt) {
                burstStore.delete(k)
            }
        }
    }
}

// shortcut: counters live in this server instance's memory, so with several Vercel instances
// the real limit is (limit x instances); move to a shared store (DB / KV) if abuse gets past it.
export function checkIpBurstRateLimit(
    ip: string,
    { scope = 'burst', max = MAX_REQUESTS_PER_MINUTE, windowMs = RATE_LIMIT_WINDOW_MS } = {}
): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now()
    cleanupExpiredStores(now)

    const key = `${scope}:${ip}`
    const existing = burstStore.get(key)

    if (!existing || now > existing.resetAt) {
        burstStore.set(key, { count: 1, resetAt: now + windowMs })
        return { allowed: true, retryAfterSec: 0 }
    }

    existing.count += 1
    burstStore.set(key, existing)

    if (existing.count > max) {
        const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
        return { allowed: false, retryAfterSec }
    }

    return { allowed: true, retryAfterSec: 0 }
}

function getActiveRecord(key: string, now: number): AttemptRecord | null {
    const rec = attemptStore.get(key)
    if (!rec) return null

    if (rec.lockedUntil > 0 && now >= rec.lockedUntil) {
        attemptStore.delete(key)
        return null
    }

    if (rec.lockedUntil === 0 && now - rec.lastAttemptAt > LOCKOUT_DURATION_MS * 2) {
        attemptStore.delete(key)
        return null
    }

    return rec
}

export type LockoutStatus = {
    locked: boolean
    remainingSeconds: number
    attemptsUsed: number
    attemptsLeft: number
    maxAttempts: number
}

export function getLockoutStatus(ip: string, email?: string, cookieHeader?: string | null): LockoutStatus {
    const now = Date.now()
    const keys = [`ip:${ip}`]
    if (email) {
        keys.push(`email:${email.trim().toLowerCase()}`)
    }

    let maxCount = 0
    let maxLockedUntil = 0

    for (const key of keys) {
        const rec = getActiveRecord(key, now)
        if (rec) {
            if (rec.count > maxCount) maxCount = rec.count
            if (rec.lockedUntil > maxLockedUntil) maxLockedUntil = rec.lockedUntil
        }
    }

    const cookieRaw = extractCookieValue(cookieHeader, GUARD_COOKIE_NAME)
    const cookieData = verifyPayload(cookieRaw)
    if (cookieData) {
        if (cookieData.l > now && cookieData.l > maxLockedUntil) {
            maxLockedUntil = cookieData.l
        }
        if ((cookieData.l === 0 || cookieData.l > now) && cookieData.c > maxCount) {
            maxCount = cookieData.c
        }
    }

    const locked = maxLockedUntil > now
    const remainingSeconds = locked ? Math.max(1, Math.ceil((maxLockedUntil - now) / 1000)) : 0
    const attemptsUsed = locked ? MAX_LOGIN_ATTEMPTS : Math.min(maxCount, MAX_LOGIN_ATTEMPTS)
    const attemptsLeft = locked ? 0 : Math.max(0, MAX_LOGIN_ATTEMPTS - attemptsUsed)

    return {
        locked,
        remainingSeconds,
        attemptsUsed,
        attemptsLeft,
        maxAttempts: MAX_LOGIN_ATTEMPTS,
    }
}

export function recordFailedAttempt(
    ip: string,
    email: string,
    cookieHeader?: string | null
): LockoutStatus & { signedCookie: string } {
    const now = Date.now()
    const keys = [`ip:${ip}`]
    if (email) {
        keys.push(`email:${email.trim().toLowerCase()}`)
    }

    const currentStatus = getLockoutStatus(ip, email, cookieHeader)
    if (currentStatus.locked) {
        const lockedUntil = now + currentStatus.remainingSeconds * 1000
        return {
            ...currentStatus,
            signedCookie: signPayload({
                c: MAX_LOGIN_ATTEMPTS,
                l: lockedUntil,
                exp: lockedUntil + 60_000,
            }),
        }
    }

    const nextCount = currentStatus.attemptsUsed + 1
    const shouldLock = nextCount >= MAX_LOGIN_ATTEMPTS
    const lockedUntil = shouldLock ? now + LOCKOUT_DURATION_MS : 0

    for (const key of keys) {
        attemptStore.set(key, {
            count: nextCount,
            lockedUntil,
            lastAttemptAt: now,
        })
    }

    const remainingSeconds = shouldLock ? Math.ceil(LOCKOUT_DURATION_MS / 1000) : 0
    const signedCookie = signPayload({
        c: nextCount,
        l: lockedUntil,
        exp: (shouldLock ? lockedUntil : now + LOCKOUT_DURATION_MS * 2) + 60_000,
    })

    return {
        locked: shouldLock,
        remainingSeconds,
        attemptsUsed: Math.min(nextCount, MAX_LOGIN_ATTEMPTS),
        attemptsLeft: shouldLock ? 0 : Math.max(0, MAX_LOGIN_ATTEMPTS - nextCount),
        maxAttempts: MAX_LOGIN_ATTEMPTS,
        signedCookie,
    }
}

export function clearFailedAttempts(ip: string, email: string) {
    attemptStore.delete(`ip:${ip}`)
    if (email) {
        attemptStore.delete(`email:${email.trim().toLowerCase()}`)
    }
}
