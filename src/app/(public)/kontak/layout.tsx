import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../../lib/seo'
import JsonLd from '../../../components/common/JsonLd'

export const metadata: Metadata = buildMetadata({
    title: 'Hubungi Kami',
    description:
        'Informasi kontak, alamat sekretariat, email, dan kanal komunikasi resmi PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/kontak',
    keywords: ['Kontak IMM Kaizen', 'Sekretariat IMM UMSURA', 'Hubungi PK IMM Kaizen'],
})

export default function KontakLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <JsonLd data={breadcrumbJsonLd([{ name: 'Kontak', path: '/kontak' }])} />
            {children}
        </>
    )
}
