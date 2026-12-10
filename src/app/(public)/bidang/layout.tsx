import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../../lib/seo'
import JsonLd from '../../../components/common/JsonLd'

export const metadata: Metadata = buildMetadata({
    title: 'Profil Bidang',
    description:
        'Informasi lengkap mengenai bidang-bidang strategis dan program kerja di PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/bidang',
    keywords: ['Bidang IMM Kaizen', 'Program Kerja IMM', 'Struktur Bidang IMM UMSURA'],
})

export default function BidangLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <JsonLd data={breadcrumbJsonLd([{ name: 'Bidang', path: '/bidang' }])} />
            {children}
        </>
    )
}
