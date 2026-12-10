import BidangClient, { type Division } from './BidangClient'
import { fetchPublicRows } from '../../../lib/publicData'

// Server component: data bidang ikut di HTML awal agar terbaca mesin pencari (diperbarui ≤ 5 menit).
export const revalidate = 300

export default async function Page() {
    const initialRows = await fetchPublicRows<Division>('divisions', { column: 'created_at', ascending: true })
    return <BidangClient initialRows={initialRows} />
}
