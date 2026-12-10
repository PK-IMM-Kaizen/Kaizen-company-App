// Status "agenda selesai" kini disimpan di kolom database `agendas.is_completed`.
// Versi lama menyimpannya di localStorage browser admin dengan key di bawah ini; helper berikut
// hanya dipakai untuk memindahkan tanda lama itu ke database satu kali, lalu menghapusnya.
const LEGACY_COMPLETED_AGENDAS_KEY = 'kaizen_completed_agendas'

export function isAgendaCompleted(item: { is_completed?: unknown }): boolean {
    return item.is_completed === true
}

export function getLegacyCompletedAgendaIds(): string[] {
    if (typeof window === 'undefined') return []
    try {
        const raw = localStorage.getItem(LEGACY_COMPLETED_AGENDAS_KEY)
        if (!raw) return []
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
        return []
    }
}

export function clearLegacyCompletedAgendaIds(): void {
    if (typeof window === 'undefined') return
    try {
        localStorage.removeItem(LEGACY_COMPLETED_AGENDAS_KEY)
    } catch {
        // Ignore storage errors
    }
}

// PostgREST returns 42703 / PGRST204 when the column does not exist yet (migration not applied).
export function isMissingCompletedColumnError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false
    return error.code === '42703' || error.code === 'PGRST204' || /is_completed/.test(error.message || '')
}
