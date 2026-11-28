import type { Metadata } from 'next'
import { buildMetadata } from '../../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Profil Organisasi',
    description:
        'Mengenal sejarah, visi, misi, dan nilai perjuangan Pimpinan Komisariat Ikatan Mahasiswa Muhammadiyah (PK IMM) Kaizen Fakultas Teknik UMSURA.',
    path: '/profil',
    keywords: ['Profil PK IMM Kaizen', 'Sejarah IMM Kaizen', 'Visi Misi IMM UMSURA'],
})

export default function ProfilLayout({ children }: { children: React.ReactNode }) {
    return children
}
