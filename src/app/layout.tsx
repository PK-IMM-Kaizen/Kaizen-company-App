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
} from '../lib/seo'

const poppins = Poppins({
    subsets: ['latin'],
    weight: ['400', '500', '700', '800'],
    variable: '--font-poppins',
    display: 'swap',
})

const montserrat = Montserrat({
    subsets: ['latin'],
    weight: ['400', '700', '800'],
    variable: '--font-montserrat',
    display: 'swap',
})

const inter = Inter({
    subsets: ['latin'],
    weight: ['400', '500', '600', '700'],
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
    alternates: {
        canonical: '/',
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
        icon: '/img/logo/logo.png',
        apple: '/img/logo/logo.png',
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
    other: {
        thumbnail: 'https://pwmu.co/wp-content/uploads/2026/09/konsep-otomatis-V9a3.jpeg',
    },
}

const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
        {
            '@type': 'WebSite',
            '@id': `${SITE_URL}/#website`,
            name: SITE_NAME,
            alternateName: ['IMM Kaizen', 'IMM Komisariat Kaizen', 'PK IMM Kaizen UMSURA'],
            url: `${SITE_URL}/`,
            inLanguage: 'id-ID',
            image: 'https://pwmu.co/wp-content/uploads/2026/09/konsep-otomatis-V9a3.jpeg',
            publisher: {
                '@id': `${SITE_URL}/#organization`,
            },
        },
        {
            '@type': 'Organization',
            '@id': `${SITE_URL}/#organization`,
            name: 'Pimpinan Komisariat IMM Kaizen UMSURA',
            alternateName: ['PK IMM Kaizen', 'IMM Kaizen'],
            url: SITE_URL,
            logo: {
                '@type': 'ImageObject',
                url: `${SITE_URL}/img/logo/logo.png`,
            },
            email: 'pkimmkaizen.0@gmail.com',
            telephone: '+6289601261250',
            address: {
                '@type': 'PostalAddress',
                streetAddress: 'Universitas Muhammadiyah Surabaya, Jl. Raya Sutorejo No. 59, Dukuh Sutorejo, Kec. Mulyorejo',
                addressLocality: 'Surabaya',
                addressRegion: 'Jawa Timur',
                postalCode: '60113',
                addressCountry: 'ID',
            },
        },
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