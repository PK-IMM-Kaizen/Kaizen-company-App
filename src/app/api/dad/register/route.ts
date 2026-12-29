import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdmin } from '../../../../lib/supabase/admin'
import { checkIpBurstRateLimit, getClientIp, isGuardSecretConfigured, signToken, verifySameOrigin, verifyToken } from '../../../../lib/loginGuard'
import { rateLimitKey, sharedRateLimitHit } from '../../../../lib/sharedRateLimit'
import {
    BUKTI_MIME_EXT,
    DAD_COMPLETE_LIMIT,
    DAD_PREPARE_LIMIT,
    DAD_RATE_WINDOW_MS,
    FIELD_NAMES,
    FOTO_MIME_EXT,
    isSafeObjectName,
    maxBuktiSize,
    maxFotoSize,
    parseDadInput,
    validators,
    type FormValues,
} from '../../../../lib/dadRegistration'
import { formatTanggal } from '../../../(public)/daftar-dad/Format'
import { isPathUnderMaintenance, mergeWebSettings } from '../../../../lib/webSettings'

// Pendaftaran DAD publik (server). Dua langkah, karena foto (10MB) + bukti (5MB) melebihi batas
// body Vercel Function 4.5MB:
//   1. { step: 'prepare', values, foto: {type,size}, bukti: {type,size} }
//      -> validasi, cek is_dad_open, buat signed upload URL + tiket bertanda tangan HMAC.
//   2. Browser mengunggah kedua file langsung ke Storage memakai token itu.
//   3. { step: 'complete', ticket } -> cek file, cek is_dad_open lagi, simpan baris.
//      Bila gagal, kedua file dari tiket ini dihapus (bukan file pendaftar lain).
// Service role hanya dipakai di sini (server). Browser tidak pernah menulis tabel/bucket DAD.

const NO_STORE = { 'Cache-Control': 'no-store' }
const TICKET_TTL_MS = 30 * 60 * 1000
const FOTO_BUCKET = 'dad_photos'
const BUKTI_BUCKET = 'dad_payments'

type Ticket = { p: 'dad'; v: FormValues; f: string; b: string; exp: number }

function reply(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
    return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } })
}

// Batas memori per instance dulu, lalu batas bersama lintas instance (O3) dengan angka yang sama.
async function limited(ip: string, scope: string, max: number) {
    const r = checkIpBurstRateLimit(ip, { scope, max, windowMs: DAD_RATE_WINDOW_MS })
    const windowSec = Math.ceil(DAD_RATE_WINDOW_MS / 1000)
    const allowed =
        r.allowed && (await sharedRateLimitHit(getSupabaseAdmin, rateLimitKey(scope, ip), max, windowSec)) !== false
    return allowed
        ? null
        : reply(
              { error: 'Terlalu banyak percobaan pendaftaran. Tunggu beberapa menit lalu coba lagi.' },
              429,
              { 'Retry-After': String(r.allowed ? windowSec : r.retryAfterSec) }
          )
}

// Terbuka hanya bila is_dad_open aktif DAN halaman /daftar-dad tidak sedang maintenance.
async function isDadOpen(admin: SupabaseClient): Promise<boolean> {
    const { data, error } = await admin
        .from('site_settings')
        .select('key, value')
        .in('key', ['is_dad_open', 'web_settings'])
    if (error) throw error
    const open = data?.find(r => r.key === 'is_dad_open')?.value
    const web = mergeWebSettings(data?.find(r => r.key === 'web_settings')?.value)
    return (open === true || open === 'true') && !isPathUnderMaintenance('/daftar-dad', web)
}

async function removeFiles(admin: SupabaseClient, t: Ticket) {
    const results = await Promise.allSettled([
        admin.storage.from(FOTO_BUCKET).remove([t.f]),
        admin.storage.from(BUKTI_BUCKET).remove([t.b]),
    ])
    for (const r of results) {
        const message = r.status === 'rejected' ? String(r.reason) : r.value.error?.message
        if (message) console.error('[api/dad/register] cleanup:', message)
    }
}

function readTicket(raw: unknown): Ticket | null {
    const t = verifyToken(typeof raw === 'string' ? raw : null)
    if (!t || t.p !== 'dad' || !isSafeObjectName(t.f) || !isSafeObjectName(t.b) || !t.v || typeof t.v !== 'object') {
        return null
    }
    const v = t.v as Record<string, unknown>
    // Isi tiket ditandatangani server, tetapi tetap diperiksa ulang (defense in depth).
    if (!FIELD_NAMES.every(n => typeof v[n] === 'string' && !validators[n](v[n] as string))) return null
    return t as unknown as Ticket
}

export async function POST(request: Request) {
    if (!verifySameOrigin(request)) return reply({ error: 'Permintaan tidak diizinkan.' }, 403)
    // Tiket prepare→complete bisa jatuh ke instance berbeda: secret sementara akan menolaknya diam-diam.
    if (process.env.NODE_ENV === 'production' && !isGuardSecretConfigured()) {
        console.error('[api/dad/register] LOGIN_GUARD_SECRET belum diset; pendaftaran ditolak.')
        return reply({ error: 'Pendaftaran belum dapat diproses. Silakan coba lagi.' }, 503)
    }

    let body: Record<string, unknown>
    try {
        body = await request.json()
    } catch {
        return reply({ error: 'Format data tidak valid.' }, 400)
    }
    if (!body || typeof body !== 'object') return reply({ error: 'Format data tidak valid.' }, 400)

    const ip = getClientIp(request)
    try {
        if (body.step === 'prepare') return await prepare(body, ip)
        if (body.step === 'complete') return await complete(body, ip)
        return reply({ error: 'Langkah pendaftaran tidak dikenal.' }, 400)
    } catch (err) {
        console.error('[api/dad/register]', err instanceof Error ? err.message : err)
        return reply({ error: 'Pendaftaran belum dapat diproses. Silakan coba lagi.' }, 500)
    }
}

async function prepare(body: Record<string, unknown>, ip: string) {
    const blocked = await limited(ip, 'dad-prepare', DAD_PREPARE_LIMIT)
    if (blocked) return blocked

    const parsed = parseDadInput(body)
    if (!parsed.ok) return reply({ error: parsed.error, field: parsed.field }, 400)

    const admin = getSupabaseAdmin()
    if (!(await isDadOpen(admin))) return reply({ error: 'Pendaftaran DAD sedang ditutup.' }, 403)

    // Nama objek tidak bisa ditebak dan tidak memuat data pendaftar.
    const base = crypto.randomUUID()
    const fotoName = `${base}.${parsed.fotoExt}`
    const buktiName = `${base}.${parsed.buktiExt}`

    const [foto, bukti] = await Promise.all([
        admin.storage.from(FOTO_BUCKET).createSignedUploadUrl(fotoName),
        admin.storage.from(BUKTI_BUCKET).createSignedUploadUrl(buktiName),
    ])
    if (foto.error || bukti.error) throw foto.error ?? bukti.error

    const ticket = signToken({ p: 'dad', v: parsed.values, f: fotoName, b: buktiName, exp: Date.now() + TICKET_TTL_MS })
    return reply({
        ticket,
        foto: { path: foto.data.path, token: foto.data.token },
        bukti: { path: bukti.data.path, token: bukti.data.token },
    })
}

async function complete(body: Record<string, unknown>, ip: string) {
    const blocked = await limited(ip, 'dad-complete', DAD_COMPLETE_LIMIT)
    if (blocked) return blocked

    const t = readTicket(body.ticket)
    if (!t) return reply({ error: 'Sesi pendaftaran kedaluwarsa. Silakan kirim ulang formulir.' }, 400)

    const admin = getSupabaseAdmin()

    // Pengiriman ulang (mis. koneksi putus setelah tersimpan): jangan simpan dua kali,
    // dan jangan hapus file yang sudah dipakai baris lain.
    const { data: existing, error: existingError } = await admin
        .from('dad_registrations')
        .select('id')
        .eq('bukti_pembayaran_path', t.b)
        .maybeSingle()
    if (existingError) throw existingError
    if (existing) return reply({ ok: true })

    const [fotoInfo, buktiInfo] = await Promise.all([
        admin.storage.from(FOTO_BUCKET).info(t.f),
        admin.storage.from(BUKTI_BUCKET).info(t.b),
    ])
    const badFile =
        !fotoInfo.data || !buktiInfo.data
            ? 'Foto atau bukti pembayaran belum terunggah.'
            : !FOTO_MIME_EXT[String(fotoInfo.data.contentType).toLowerCase()] || Number(fotoInfo.data.size) > maxFotoSize
              ? 'Foto: format atau ukuran file tidak valid.'
              : !BUKTI_MIME_EXT[String(buktiInfo.data.contentType).toLowerCase()] || Number(buktiInfo.data.size) > maxBuktiSize
                ? 'Bukti pembayaran: format atau ukuran file tidak valid.'
                : ''
    if (badFile) {
        await removeFiles(admin, t)
        return reply({ error: badFile }, 400)
    }

    if (!(await isDadOpen(admin))) {
        await removeFiles(admin, t)
        return reply({ error: 'Pendaftaran DAD sudah ditutup.' }, 403)
    }

    const v = t.v
    const { error: insertError } = await admin.from('dad_registrations').insert({
        nama_lengkap: v.namaLengkap,
        nomor_hp: v.nomorHp,
        tempat_tanggal_lahir: `${v.tempatLahir}, ${formatTanggal(v.tanggalLahir)}`,
        nim: v.nim,
        asal: v.asal,
        alamat_sekarang: v.alamatSekarang,
        prodi: v.prodi,
        // Hanya nama objek, bukan URL penuh: tidak terikat ke URL project Supabase.
        foto_url: t.f,
        bukti_pembayaran_path: t.b,
    })

    if (insertError) {
        // 23505 = baris lain sudah memakai file ini (pengiriman ganda bersamaan): file milik baris itu.
        if (insertError.code === '23505') return reply({ ok: true })
        await removeFiles(admin, t)
        throw insertError
    }

    return reply({ ok: true })
}
