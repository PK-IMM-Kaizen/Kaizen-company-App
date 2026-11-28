import type { Metadata } from 'next'
import { buildMetadata } from '../../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Struktur Kepengurusan',
    description:
        'Daftar pengurus harian dan pimpinan bidang Pimpinan Komisariat IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/kepengurusan',
    keywords: ['Kepengurusan IMM Kaizen', 'Pengurus PK IMM Kaizen', 'Pimpinan IMM UMSURA'],
})

export default function KepengurusanLayout({ children }: { children: React.ReactNode }) {
    return children
}
