import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../../lib/seo'
import JsonLd from '../../../components/common/JsonLd'

export const metadata: Metadata = buildMetadata({
    title: 'Alumni & Page Inspiratif',
    description:
        'Jejak alumni dan tokoh inspiratif Pimpinan Komisariat IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/alumni',
    keywords: ['Alumni IMM Kaizen', 'Kader Inspiratif IMM', 'Alumni Teknik UMSURA'],
})

export default function AlumniLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <JsonLd data={breadcrumbJsonLd([{ name: 'Alumni', path: '/alumni' }])} />
            {children}
        </>
    )
}
