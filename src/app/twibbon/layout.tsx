import type { Metadata } from 'next'
import { buildMetadata } from '../../lib/seo'
import MaintenanceGuard from '../../components/common/MaintenanceGuard'

export const metadata: Metadata = buildMetadata({
    title: 'Twibbon Resmi',
    description:
        'Buat dan unduh twibbon resmi kegiatan PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya dengan mudah.',
    path: '/twibbon',
    keywords: ['Twibbon IMM Kaizen', 'Twibbon DAD IMM', 'Twibbon UMSURA'],
})

export default function TwibbonLayout({ children }: { children: React.ReactNode }) {
    return <MaintenanceGuard>{children}</MaintenanceGuard>
}
