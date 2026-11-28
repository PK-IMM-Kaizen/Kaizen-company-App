import type { Metadata } from 'next'
import { buildMetadata } from '../../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Profil Bidang',
    description:
        'Informasi lengkap mengenai bidang-bidang strategis dan program kerja di PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/bidang',
    keywords: ['Bidang IMM Kaizen', 'Program Kerja IMM', 'Struktur Bidang IMM UMSURA'],
})

export default function BidangLayout({ children }: { children: React.ReactNode }) {
    return children
}
