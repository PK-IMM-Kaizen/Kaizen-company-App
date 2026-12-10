import KepengurusanClient, { type PengurusRow } from './KepengurusanClient'
import { fetchPublicRows } from '../../../lib/publicData'

// Server component: data pengurus ikut di HTML awal agar terbaca mesin pencari (diperbarui ≤ 5 menit).
export const revalidate = 300

export default async function Page() {
    const initialRows = await fetchPublicRows<PengurusRow>('pengurus', { column: 'created_at', ascending: true })
    return <KepengurusanClient initialRows={initialRows} />
}
