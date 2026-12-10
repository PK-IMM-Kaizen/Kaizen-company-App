import type { Metadata } from 'next'
import { buildMetadata, breadcrumbJsonLd } from '../../../lib/seo'
import JsonLd from '../../../components/common/JsonLd'

export const metadata: Metadata = buildMetadata({
    title: 'Pendaftaran Darul Arqam Dasar (DAD)',
    description:
        'Formulir pendaftaran resmi Darul Arqam Dasar (DAD) PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya. Daftar sekarang dan unduh kartu peserta.',
    path: '/daftar-dad',
    keywords: ['Daftar DAD IMM Kaizen', 'Darul Arqam Dasar UMSURA', 'Pendaftaran Kader IMM'],
})

export default function DaftarDadLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <JsonLd data={breadcrumbJsonLd([{ name: 'Pendaftaran DAD', path: '/daftar-dad' }])} />
            {children}
        </>
    )
}
