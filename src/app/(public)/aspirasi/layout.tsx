import type { Metadata } from 'next'
import { buildMetadata } from '../../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Kotak Aspirasi',
    description:
        'Sampaikan aspirasi, kritik, saran, dan masukan membangun untuk kemajuan PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/aspirasi',
    keywords: ['Kotak Aspirasi IMM Kaizen', 'Saran Mahasiswa Teknik UMSURA'],
})

export default function AspirasiLayout({ children }: { children: React.ReactNode }) {
    return children
}
