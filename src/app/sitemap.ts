import type { MetadataRoute } from 'next'
import { createClient } from '@supabase/supabase-js'
import { SITE_URL, toIsoDate } from '../lib/seo'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const staticRoutes: MetadataRoute.Sitemap = [
        { url: `${SITE_URL}/`, changeFrequency: 'daily', priority: 1.0 },
        { url: `${SITE_URL}/profil`, changeFrequency: 'monthly', priority: 0.9 },
        { url: `${SITE_URL}/berita`, changeFrequency: 'daily', priority: 0.9 },
        { url: `${SITE_URL}/bidang`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${SITE_URL}/kepengurusan`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${SITE_URL}/kaizen-company`, changeFrequency: 'weekly', priority: 0.8 },
        { url: `${SITE_URL}/daftar-dad`, changeFrequency: 'weekly', priority: 0.8 },
        { url: `${SITE_URL}/alumni`, changeFrequency: 'weekly', priority: 0.7 },
        { url: `${SITE_URL}/kontak`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${SITE_URL}/aspirasi`, changeFrequency: 'monthly', priority: 0.6 },
        { url: `${SITE_URL}/twibbon`, changeFrequency: 'monthly', priority: 0.6 },
    ]

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!supabaseUrl || !supabaseKey) {
        return staticRoutes
    }

    try {
        const supabase = createClient(supabaseUrl, supabaseKey)
        const { data: newsItems } = await supabase
            .from('news')
            .select('slug, publish_date, created_at, updated_at')
            .eq('status', 'published')
            .order('id', { ascending: false })

        const dynamicNewsRoutes: MetadataRoute.Sitemap = (newsItems || [])
            .filter((item) => Boolean(item.slug))
            .map((item) => {
                // Tanggal asli (bukan "sekarang") supaya Google mempercayai lastmod.
                const lastModified = toIsoDate(item.updated_at, item.publish_date, item.created_at)

                return {
                    url: `${SITE_URL}/berita/${encodeURIComponent(item.slug)}`,
                    ...(lastModified ? { lastModified } : {}),
                    changeFrequency: 'weekly' as const,
                    priority: 0.7,
                }
            })

        return [...staticRoutes, ...dynamicNewsRoutes]
    } catch {
        return staticRoutes
    }
}
