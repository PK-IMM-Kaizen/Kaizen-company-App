import type { Metadata } from 'next'
import type { BreadcrumbList, Organization, WithContext } from 'schema-dts'

export const SITE_URL = 'https://www.imm-kaizen.org'
export const SITE_NAME = 'PK IMM Kaizen'
// Nama merek di setiap judul tab/hasil Google ("Profil Organisasi | PK IMM Kaizen").
export const SITE_TEMPLATE = '%s | PK IMM Kaizen'
export const SITE_DEFAULT_TITLE = 'Website Resmi PK IMM Kaizen - Fakultas Teknik UMSURA'
export const SITE_DESCRIPTION =
    'Pusat Informasi dan Media PK IMM Kaizen. Website resmi Ikatan Mahasiswa Muhammadiyah (IMM) Komisariat Kaizen Fakultas Teknik Universitas Muhammadiyah Surabaya.'
export const DEFAULT_OG_IMAGE = '/opengraph-image'

export const DEFAULT_KEYWORDS = [
    'IMM',
    'PK IMM Kaizen',
    'IMM Komisariat Kaizen',
    'IMM Kaizen',
    'Ikatan Mahasiswa Muhammadiyah',
    'Fakultas Teknik UMSURA',
    'UMSURA',
    'Universitas Muhammadiyah Surabaya',
    'Organisasi Mahasiswa Surabaya',
]

type PageMetadataInput = {
    title: string
    description: string
    path: string
    keywords?: string[]
    image?: string
    noIndex?: boolean
}

export function buildMetadata({
    title,
    description,
    path,
    keywords = [],
    image = DEFAULT_OG_IMAGE,
    noIndex = false,
}: PageMetadataInput): Metadata {
    const mergedKeywords = Array.from(new Set([...DEFAULT_KEYWORDS, ...keywords]))

    return {
        title,
        description,
        keywords: mergedKeywords,
        alternates: {
            canonical: path,
        },
        openGraph: {
            title,
            description,
            url: path,
            siteName: SITE_NAME,
            locale: 'id_ID',
            type: 'website',
            images: [
                {
                    url: image,
                    width: 1200,
                    height: 630,
                    alt: title,
                },
            ],
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [image],
        },
        ...(noIndex
            ? {
                  robots: {
                      index: false,
                      follow: false,
                      googleBot: {
                          index: false,
                          follow: false,
                      },
                  },
              }
            : {}),
    }
}

// ---------------------------------------------------------------------------
// Data terstruktur (schema.org) bersama. Satu sumber untuk identitas organisasi
// supaya Google menghubungkan semua halaman ke entitas yang sama (@id).
// ---------------------------------------------------------------------------
export const ORGANIZATION_ID = `${SITE_URL}/#organization`
export const WEBSITE_ID = `${SITE_URL}/#website`
export const LOGO_URL = `${SITE_URL}/img/logo/logo-512.png`
export const INSTAGRAM_URL = 'https://www.instagram.com/imm_kaizen'

export const organizationJsonLd: Organization = {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'Pimpinan Komisariat IMM Kaizen UMSURA',
    alternateName: [
        'PK IMM Kaizen',
        'IMM Kaizen',
        'IMM Komisariat Kaizen',
        'Ikatan Mahasiswa Muhammadiyah Komisariat Kaizen',
    ],
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    logo: { '@type': 'ImageObject', url: LOGO_URL },
    image: LOGO_URL,
    foundingDate: '2017',
    email: 'pkimmkaizen.0@gmail.com',
    telephone: '+6289601261250',
    sameAs: [INSTAGRAM_URL],
    parentOrganization: {
        '@type': 'Organization',
        name: 'Ikatan Mahasiswa Muhammadiyah (IMM) Cabang Surabaya',
    },
    address: {
        '@type': 'PostalAddress',
        streetAddress:
            'Universitas Muhammadiyah Surabaya, Jl. Raya Sutorejo No. 59, Dukuh Sutorejo, Kec. Mulyorejo',
        addressLocality: 'Surabaya',
        addressRegion: 'Jawa Timur',
        postalCode: '60113',
        addressCountry: 'ID',
    },
}

export type Crumb = { name: string; path: string }

export function breadcrumbJsonLd(crumbs: Crumb[]): WithContext<BreadcrumbList> {
    return { '@context': 'https://schema.org', ...breadcrumbList(crumbs) }
}

// Tanpa @context, untuk dimasukkan ke dalam @graph.
export function breadcrumbList(crumbs: Crumb[]): BreadcrumbList {
    const all = [{ name: 'Beranda', path: '/' }, ...crumbs]
    return {
        '@type': 'BreadcrumbList',
        itemListElement: all.map((c, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: c.name,
            item: c.path === '/' ? SITE_URL : `${SITE_URL}${c.path}`,
        })),
    }
}

// Tanggal di tabel news bertipe text; kembalikan ISO hanya jika benar-benar valid.
export function toIsoDate(...candidates: Array<string | null | undefined>): string | undefined {
    for (const raw of candidates) {
        if (!raw) continue
        const parsed = new Date(raw)
        if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
    }
    return undefined
}
