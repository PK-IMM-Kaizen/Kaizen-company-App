import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../../lib/seo'
import JsonLd from '../../../components/common/JsonLd'

export const metadata: Metadata = buildMetadata({
    title: 'Struktur Kepengurusan',
    description:
        'Daftar pengurus harian dan pimpinan bidang Pimpinan Komisariat IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/kepengurusan',
    keywords: ['Kepengurusan IMM Kaizen', 'Pengurus PK IMM Kaizen', 'Pimpinan IMM UMSURA'],
})

export default function KepengurusanLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <JsonLd data={breadcrumbJsonLd([{ name: 'Kepengurusan', path: '/kepengurusan' }])} />
            {children}
        </>
    )
}
