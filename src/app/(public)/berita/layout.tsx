import type { Metadata } from 'next'
import { buildMetadata } from '../../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Berita & Dokumentasi Kegiatan',
    description:
        'Berita terkini, artikel kaderisasi, opini, dan dokumentasi kegiatan PK IMM Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.',
    path: '/berita',
    keywords: ['Berita IMM Kaizen', 'Artikel IMM', 'Dokumentasi Kegiatan IMM UMSURA'],
})

export default function BeritaLayout({ children }: { children: React.ReactNode }) {
    // Breadcrumb dibuat per halaman (daftar berita & detail artikel), bukan di layout.
    return children
}
