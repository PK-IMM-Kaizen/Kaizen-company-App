import type { Metadata } from 'next'
import type { AboutPage, WithContext } from 'schema-dts'
import { SITE_URL, WEBSITE_ID, ORGANIZATION_ID, buildMetadata, breadcrumbJsonLd } from '../../../lib/seo'
import JsonLd from '../../../components/common/JsonLd'

export const metadata: Metadata = buildMetadata({
    title: 'Profil Organisasi: Sejarah, Visi & Misi',
    description:
        'Mengenal sejarah, visi, misi, dan nilai perjuangan Pimpinan Komisariat Ikatan Mahasiswa Muhammadiyah (PK IMM) Kaizen Fakultas Teknik UMSURA.',
    path: '/profil',
    keywords: ['Profil PK IMM Kaizen', 'Sejarah IMM Kaizen', 'Visi Misi IMM UMSURA'],
})

const aboutJsonLd: WithContext<AboutPage> = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: 'Profil PK IMM Kaizen',
    url: `${SITE_URL}/profil`,
    inLanguage: 'id-ID',
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': ORGANIZATION_ID },
    mainEntity: { '@id': ORGANIZATION_ID },
}

export default function ProfilLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <JsonLd data={[aboutJsonLd, breadcrumbJsonLd([{ name: 'Profil', path: '/profil' }])]} />
            {children}
        </>
    )
}
