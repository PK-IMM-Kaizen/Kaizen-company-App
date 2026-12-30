import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabase/admin'
import { NO_STORE, jsonError, requireSuperAdmin, serverError } from '../../../../lib/apiAuth'
import { monthRange, toCsv, type LogRow } from '../../../../lib/logExport'

const PAGE = 1000
const MAX_ROWS = 50000

// GET /api/system-logs/export?bulan=YYYY-MM: arsip CSV bulanan untuk superadmin (prosedur retensi).
export async function GET(request: Request) {
    const auth = await requireSuperAdmin(request, { mutation: false })
    if (auth.error) return auth.error

    const bulan = new URL(request.url).searchParams.get('bulan')
    const range = monthRange(bulan)
    if (!range) return jsonError('Parameter bulan harus berformat YYYY-MM.', 400)

    const rows: LogRow[] = []
    for (let from = 0; from < MAX_ROWS; from += PAGE) {
        const { data, error } = await getSupabaseAdmin()
            .from('system_logs')
            .select('created_at, action, module, type, user_email, admin_name, target, details')
            .gte('created_at', range.start)
            .lt('created_at', range.end)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, from + PAGE - 1)
        if (error) return serverError('export system_logs', error, 'Gagal mengekspor log.', 500)
        rows.push(...(data ?? []))
        if (!data || data.length < PAGE) break
    }
    if (rows.length >= MAX_ROWS) return jsonError('Log bulan ini terlalu banyak untuk satu ekspor.', 413)

    return new NextResponse(toCsv(rows), {
        headers: {
            ...NO_STORE,
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="system-logs-${bulan}.csv"`,
            'X-Content-Type-Options': 'nosniff',
        },
    })
}
