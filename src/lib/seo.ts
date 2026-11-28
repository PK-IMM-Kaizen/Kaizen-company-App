import type { Metadata } from 'next'

export const SITE_URL = 'https://www.imm-kaizen.org'
export const SITE_NAME = 'PK IMM Kaizen'
export const SITE_TEMPLATE = '%s | IMM Komisariat Kaizen'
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
