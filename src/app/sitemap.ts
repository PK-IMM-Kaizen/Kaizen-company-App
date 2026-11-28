import type { MetadataRoute } from 'next'
import { createClient } from '@supabase/supabase-js'
import { SITE_URL } from '../lib/seo'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const now = new Date()

    const staticRoutes: MetadataRoute.Sitemap = [
        { url: `${SITE_URL}`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
        { url: `${SITE_URL}/profil`, lastModified: now, changeFrequency: 'monthly', priority: 0.9 },
        { url: `${SITE_URL}/berita`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
        { url: `${SITE_URL}/bidang`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${SITE_URL}/kepengurusan`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${SITE_URL}/kaizen-company`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
        { url: `${SITE_URL}/daftar-dad`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
        { url: `${SITE_URL}/alumni`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
        { url: `${SITE_URL}/kontak`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${SITE_URL}/aspirasi`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
        { url: `${SITE_URL}/twibbon`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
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
            .select('slug, publish_date, created_at')
            .eq('status', 'published')
            .order('id', { ascending: false })

        const dynamicNewsRoutes: MetadataRoute.Sitemap = (newsItems || [])
            .filter((item) => Boolean(item.slug))
            .map((item) => {
                const rawDate = item.publish_date || item.created_at
                const parsedDate = rawDate ? new Date(rawDate) : now
                const lastModified = Number.isNaN(parsedDate.getTime()) ? now : parsedDate

                return {
                    url: `${SITE_URL}/berita/${item.slug}`,
                    lastModified,
                    changeFrequency: 'weekly' as const,
                    priority: 0.7,
                }
            })

        return [...staticRoutes, ...dynamicNewsRoutes]
    } catch {
        return staticRoutes
    }
}
