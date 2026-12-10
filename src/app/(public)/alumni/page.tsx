import AlumniClient, { type Alumni } from './AlumniClient'
import { fetchPublicRows } from '../../../lib/publicData'

// Server component: data alumni ikut di HTML awal agar terbaca mesin pencari (diperbarui ≤ 5 menit).
export const revalidate = 300

export default async function Page() {
    const initialRows = await fetchPublicRows<Alumni>('alumni', { column: 'batch', ascending: false })
    return <AlumniClient initialRows={initialRows} />
}
