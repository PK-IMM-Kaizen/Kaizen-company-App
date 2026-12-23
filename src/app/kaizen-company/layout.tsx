import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../lib/seo'
import JsonLd from '../../components/common/JsonLd'
import MaintenanceGuard from '../../components/common/MaintenanceGuard'
import NavProgress from '../../components/common/NavProgress'

export const metadata: Metadata = buildMetadata({
    title: 'Kaizen Company',
    description:
        'Badan Usaha Milik Komisariat (BUMK) PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya. Temukan produk resmi, merchandise, dan layanan kewirausahaan kader.',
    path: '/kaizen-company',
    keywords: ['Kaizen Company', 'Ekowir IMM Kaizen', 'Merchandise IMM', 'Kewirausahaan Mahasiswa'],
})

export default function KaizenCompanyLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <MaintenanceGuard>
            <NavProgress />
            <JsonLd data={breadcrumbJsonLd([{ name: 'Kaizen Company', path: '/kaizen-company' }])} />
            <div className="mk-public min-h-screen flex flex-col bg-[#0A0A0A] text-white font-sans scroll-smooth selection:bg-[#C8102E] selection:text-white">
                {children}
            </div>
        </MaintenanceGuard>
    )
}
