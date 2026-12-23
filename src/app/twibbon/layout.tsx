import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../lib/seo'
import JsonLd from '../../components/common/JsonLd'
import MaintenanceGuard from '../../components/common/MaintenanceGuard'
import NavProgress from '../../components/common/NavProgress'

export const metadata: Metadata = buildMetadata({
    title: 'Twibbon Resmi',
    description:
        'Buat dan unduh twibbon resmi kegiatan PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya dengan mudah.',
    path: '/twibbon',
    keywords: ['Twibbon IMM Kaizen', 'Twibbon DAD IMM', 'Twibbon UMSURA'],
})

export default function TwibbonLayout({ children }: { children: React.ReactNode }) {
    return (
        <MaintenanceGuard>
            <NavProgress />
            <JsonLd data={breadcrumbJsonLd([{ name: 'Twibbon', path: '/twibbon' }])} />
            <div className="mk-public">{children}</div>
        </MaintenanceGuard>
    )
}
