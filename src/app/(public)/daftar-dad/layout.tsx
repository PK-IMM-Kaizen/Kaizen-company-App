import type { Metadata } from 'next'
import { buildMetadata } from '../../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Pendaftaran Darul Arqam Dasar (DAD)',
    description:
        'Formulir pendaftaran resmi Darul Arqam Dasar (DAD) PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya. Daftar sekarang dan unduh kartu peserta.',
    path: '/daftar-dad',
    keywords: ['Daftar DAD IMM Kaizen', 'Darul Arqam Dasar UMSURA', 'Pendaftaran Kader IMM'],
})

export default function DaftarDadLayout({ children }: { children: React.ReactNode }) {
    return children
}
