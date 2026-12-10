import type { Metadata } from 'next'
import { Poppins, Montserrat, Inter, Plus_Jakarta_Sans } from 'next/font/google'
import { serializeJsonLd } from '../lib/jsonLd'
import './globals.css'
import './feed.css'
import {
    SITE_URL,
    SITE_NAME,
    SITE_TEMPLATE,
    SITE_DEFAULT_TITLE,
    SITE_DESCRIPTION,
    DEFAULT_KEYWORDS,
    DEFAULT_OG_IMAGE,
    LOGO_URL,
    WEBSITE_ID,
    ORGANIZATION_ID,
    organizationJsonLd,
} from '../lib/seo'
import type { Graph } from 'schema-dts'

const poppins = Poppins({
    subsets: ['latin'],
    weight: ['400', '500', '700', '800'],
    variable: '--font-poppins',
    display: 'swap',
})

const montserrat = Montserrat({
    subsets: ['latin'],
    weight: ['400', '500', '600', '700', '800', '900'],
    variable: '--font-montserrat',
    display: 'swap',
})

const inter = Inter({
    subsets: ['latin'],
    weight: ['300', '400', '500', '600', '700'],
    variable: '--font-inter',
    display: 'swap',
})

const plusJakartaSans = Plus_Jakarta_Sans({
    subsets: ['latin'],
    weight: ['400', '500', '600', '700', '800'],
    variable: '--font-plus-jakarta',
    display: 'swap',
})

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: {
        template: SITE_TEMPLATE,
        default: SITE_DEFAULT_TITLE,
    },
    description: SITE_DESCRIPTION,
    keywords: DEFAULT_KEYWORDS,
    authors: [{ name: SITE_NAME, url: SITE_URL }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    formatDetection: {
        email: false,
        address: false,
        telephone: false,
    },
    verification: {
        google: 'dBYMVkOGaSpCQ4wfo-bOkVOFVNJNAAYXq2HPpECeSis',
    },
    robots: {
        index: true,
        follow: true,
        googleBot: {
            index: true,
            follow: true,
            'max-video-preview': -1,
            'max-image-preview': 'large',
            'max-snippet': -1,
        },
    },
    icons: {
        icon: '/img/logo/icon-192.png',
        apple: '/img/logo/apple-icon-180.png',
    },
    openGraph: {
        title: SITE_DEFAULT_TITLE,
        description: SITE_DESCRIPTION,
        url: SITE_URL,
        siteName: SITE_NAME,
        images: [
            {
                url: DEFAULT_OG_IMAGE,
                width: 1200,
                height: 630,
                alt: 'Logo dan Identitas PK IMM Kaizen',
            },
        ],
        locale: 'id_ID',
        type: 'website',
    },
    twitter: {
        card: 'summary_large_image',
        title: SITE_DEFAULT_TITLE,
        description: SITE_DESCRIPTION,
        images: [DEFAULT_OG_IMAGE],
    },
}

const structuredData: Graph = {
    '@context': 'https://schema.org',
    '@graph': [
        {
            '@type': 'WebSite',
            '@id': WEBSITE_ID,
            name: SITE_NAME,
            alternateName: ['IMM Kaizen', 'IMM Komisariat Kaizen', 'PK IMM Kaizen UMSURA'],
            url: `${SITE_URL}/`,
            inLanguage: 'id-ID',
            image: LOGO_URL,
            publisher: { '@id': ORGANIZATION_ID },
        },
        organizationJsonLd,
    ],
}

export default function RootLayout({
                                       children,
                                   }: {
    children: React.ReactNode
}) {
    return (
        <html
            lang="id"
            data-scroll-behavior="smooth"
            className={`${poppins.variable} ${montserrat.variable} ${inter.variable} ${plusJakartaSans.variable}`}
        >
        <body>
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
                __html: serializeJsonLd(structuredData),
            }}
        />
        {children}
        </body>
        </html>
    )
}