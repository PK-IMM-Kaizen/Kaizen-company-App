const COMPLETED_AGENDAS_KEY = 'kaizen_completed_agendas'

export function getCompletedAgendaIds(): string[] {
    if (typeof window === 'undefined') return []
    try {
        const raw = localStorage.getItem(COMPLETED_AGENDAS_KEY)
        if (!raw) return []
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
        return []
    }
}

export function setAgendaCompleted(id: string, completed: boolean): string[] {
    const current = new Set(getCompletedAgendaIds())
    const targetId = String(id)

    if (completed) {
        current.add(targetId)
    } else {
        current.delete(targetId)
    }

    const updated = Array.from(current)
    if (typeof window !== 'undefined') {
        try {
            localStorage.setItem(COMPLETED_AGENDAS_KEY, JSON.stringify(updated))
        } catch {
            // Ignore storage quota errors
        }
    }
    return updated
}
