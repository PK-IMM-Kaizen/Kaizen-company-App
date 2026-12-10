import { createClient } from '@supabase/supabase-js'
import BeritaClient, { type NewsArticle } from './BeritaClient'
import { SITE_URL, SITE_NAME, breadcrumbJsonLd } from '../../../lib/seo'
import { serializeJsonLd } from '../../../lib/jsonLd'

export const revalidate = 300

async function getPublishedNews(): Promise<NewsArticle[]> {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!supabaseUrl || !supabaseKey) {
        return []
    }

    try {
        const supabase = createClient(supabaseUrl, supabaseKey)
        const { data, error } = await supabase
            .from('news')
            .select('*')
            .eq('status', 'published')
            .order('id', { ascending: false })

        if (error || !data) return []

        return data.map((item: any) => ({
            id: item.id,
            title: item.title || '',
            slug: item.slug || item.id.toString(),
            excerpt: item.excerpt || '',
            content: item.content || '',
            category: item.category || 'Organisasi',
            date: item.date || '',
            publishDate: item.publish_date || item.created_at || '',
            cover: item.cover || '',
            gallery: Array.isArray(item.gallery) ? item.gallery : [],
            status: item.status || 'published',
            pwmuUrl: item.pwmu_url || '',
            author: item.author || 'Tim Redaksi',
            newsType: item.news_type || (item.pwmu_url ? 'pwmu' : 'internal'),
        }))
    } catch {
        return []
    }
}

export default async function BeritaPage() {
    const initialNews = await getPublishedNews()

    const collectionJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Berita & Dokumentasi PK IMM Kaizen',
        url: `${SITE_URL}/berita`,
        isPartOf: {
            '@id': `${SITE_URL}/#website`,
        },
        publisher: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: SITE_URL,
        },
        mainEntity: {
            '@type': 'ItemList',
            itemListElement: initialNews.slice(0, 20).map((item, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                url: item.newsType === 'pwmu' && item.pwmuUrl ? item.pwmuUrl : `${SITE_URL}/berita/${item.slug}`,
                name: item.title,
            })),
        },
    }

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: serializeJsonLd([
                        collectionJsonLd,
                        breadcrumbJsonLd([{ name: 'Berita', path: '/berita' }]),
                    ]),
                }}
            />
            <BeritaClient initialNews={initialNews} />
        </>
    )
}
