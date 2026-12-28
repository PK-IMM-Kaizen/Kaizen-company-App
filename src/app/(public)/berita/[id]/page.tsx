import { cache } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import WhatsAppChannelCta from '../../../../components/common/WhatsAppChannelCta'
import type { Graph, Organization, Person } from 'schema-dts'
import { createClient } from '@supabase/supabase-js'
import { Calendar, Newspaper, ExternalLink, ChevronRight, User, Image as ImageIcon, Link as LinkIcon } from 'lucide-react'
import {
    SITE_URL,
    SITE_NAME,
    DEFAULT_OG_IMAGE,
    LOGO_URL,
    ORGANIZATION_ID,
    WEBSITE_ID,
    breadcrumbList,
    toIsoDate,
} from '../../../../lib/seo'
import { serializeJsonLd } from '../../../../lib/jsonLd'
import { isOptimizableImage } from '../../../../lib/imageHosts'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const supabase = createClient(supabaseUrl, supabaseKey)

export const revalidate = 300

function normalizeImageUrl(rawUrl?: string | null): string | null {
    if (!rawUrl || typeof rawUrl !== 'string') return null
    const trimmed = rawUrl.trim()
    if (!trimmed || trimmed.startsWith('data:')) return null
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        return encodeURI(trimmed)
    }
    if (trimmed.startsWith('/')) {
        return encodeURI(`${SITE_URL}${trimmed}`)
    }
    return null
}

function resolveNewsOgImage(cover?: string | null, gallery?: unknown): string {
    const coverUrl = normalizeImageUrl(cover)
    if (coverUrl) return coverUrl

    if (Array.isArray(gallery)) {
        for (const entry of gallery) {
            const galleryUrl = normalizeImageUrl(typeof entry === 'string' ? entry : null)
            if (galleryUrl) return galleryUrl
        }
    }

    return `${SITE_URL}${DEFAULT_OG_IMAGE}`
}

function buildExcerpt(excerpt?: string | null, content?: string | null): string {
    const raw = (excerpt && excerpt.trim()) || content || ''
    const cleaned = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    if (!cleaned) return 'Berita terbaru dari PK IMM Kaizen Fakultas Teknik UMSURA.'
    if (cleaned.length <= 155) return cleaned
    return cleaned.slice(0, 152).replace(/\s+\S*$/, '') + '...'
}

// Ringkasan untuk berita PWMU: pakai excerpt; jika kosong, potong isi ±400 karakter.
function buildPwmuSummary(excerpt?: string | null, content?: string | null): string {
    const fromExcerpt = (excerpt || '').trim()
    if (fromExcerpt) return fromExcerpt
    const plain = (content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    if (plain.length <= 400) return plain
    return plain.slice(0, 400).replace(/\s+\S*$/, '') + '…'
}

// "Tim Redaksi" bukan nama orang: atribusikan ke organisasi agar data terstruktur valid.
function authorJsonLd(author?: string | null): Person | Organization {
    const name = (author || '').trim()
    if (!name || /^tim redaksi$/i.test(name)) {
        return { '@type': 'Organization', '@id': ORGANIZATION_ID, name: SITE_NAME, url: SITE_URL }
    }
    return { '@type': 'Person', name }
}

// Only published articles are public; drafts must not be reachable by slug or sequential id.
const getNewsBySlug = cache(async (slug: string) => {
    const bySlug = await supabase
        .from('news')
        .select('*')
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle()

    if (bySlug.data || !/^\d+$/.test(slug)) {
        return bySlug
    }

    return supabase
        .from('news')
        .select('*')
        .eq('id', Number(slug))
        .eq('status', 'published')
        .maybeSingle()
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const resolvedParams = await params
    const paramSlug = resolvedParams.id

    const { data: rawItem } = await getNewsBySlug(paramSlug)

    if (!rawItem) {
        return {
            title: 'Berita Tidak Ditemukan',
            alternates: { canonical: null },
            robots: {
                index: false,
                follow: false,
            },
        }
    }

    const excerpt = buildExcerpt(rawItem.excerpt, rawItem.content)
    const ogImage = resolveNewsOgImage(rawItem.cover, rawItem.gallery)
    const canonicalSlug = rawItem.slug || paramSlug
    const canonicalPath = `/berita/${canonicalSlug}`
    const publishedIso = toIsoDate(rawItem.publish_date, rawItem.created_at)
    const modifiedIso = toIsoDate(rawItem.updated_at, rawItem.publish_date, rawItem.created_at)
    const isPublished = !rawItem.status || rawItem.status === 'published'

    return {
        title: rawItem.title,
        description: excerpt,
        keywords: [
            rawItem.category || 'Berita',
            'Berita IMM',
            'IMM Kaizen',
            'UMSURA',
            rawItem.author || 'Tim Redaksi',
        ],
        alternates: {
            canonical: canonicalPath,
        },
        robots: isPublished
            ? undefined
            : {
                  index: false,
                  follow: false,
              },
        openGraph: {
            title: rawItem.title,
            description: excerpt,
            url: `${SITE_URL}${canonicalPath}`,
            siteName: SITE_NAME,
            locale: 'id_ID',
            images: [
                {
                    url: ogImage,
                    ...(ogImage.startsWith('https://') ? { secureUrl: ogImage } : {}),
                    width: 1200,
                    height: 630,
                    alt: rawItem.title,
                },
            ],
            type: 'article',
            publishedTime: publishedIso,
            modifiedTime: modifiedIso,
            section: rawItem.category || 'Organisasi',
            authors: [rawItem.author || 'Tim Redaksi'],
        },
        twitter: {
            card: 'summary_large_image',
            title: rawItem.title,
            description: excerpt,
            images: [
                {
                    url: ogImage,
                    alt: rawItem.title,
                },
            ],
        },
    }
}

export default async function DetailBerita({ params }: { params: Promise<{ id: string }> }) {
    const resolvedParams = await params
    const paramSlug = resolvedParams.id

    const { data: rawItem, error } = await getNewsBySlug(paramSlug)

    // Status 404 sungguhan (bukan halaman 200 "tidak ditemukan") agar tidak dianggap soft 404.
    if (error || !rawItem) notFound()

    const { data: rawRelated } = await supabase
        .from('news')
        .select('*')
        .eq('status', 'published')
        .neq('id', rawItem.id)
        .order('id', { ascending: false })
        .limit(3)

    const item = {
        title: rawItem.title || '',
        content: rawItem.content || '',
        category: rawItem.category || 'Organisasi',
        date: rawItem.date || '',
        publishDate: rawItem.publish_date || rawItem.created_at || '',
        cover: rawItem.cover || '',
        // Hanya http(s): nilai dari admin dirender sebagai href.
        pwmuUrl: /^https?:\/\//i.test(rawItem.pwmu_url || '') ? rawItem.pwmu_url : '',
        author: rawItem.author || 'Tim Redaksi',
        gallery: Array.isArray(rawItem.gallery) ? rawItem.gallery : []
    }

    // Berita PWMU: halaman ini hanya ringkasan, isi lengkap dibaca di pwmu.co.
    const isPwmu =
        (rawItem.news_type || (rawItem.pwmu_url ? 'pwmu' : 'internal')) === 'pwmu' && Boolean(item.pwmuUrl)
    const pwmuSummary = isPwmu ? buildPwmuSummary(rawItem.excerpt, rawItem.content) : ''

    const related = (rawRelated || []).map((r: any) => ({
        id: r.id,
        title: r.title,
        slug: r.slug || r.id.toString(),
        category: r.category,
        cover: r.cover,
        publishDate: r.publish_date || r.created_at || '',
        excerpt: r.excerpt || (r.content ? r.content.substring(0, 100) + '...' : ''),
        newsType: r.news_type || (r.pwmu_url ? 'pwmu' : 'internal'),
        pwmuUrl: /^https?:\/\//i.test(r.pwmu_url || '') ? r.pwmu_url : ''
    }))

    const articleUrl = `${SITE_URL}/berita/${rawItem.slug || paramSlug}`
    const articleDescription = buildExcerpt(rawItem.excerpt, item.content)
    const articleOgImage = resolveNewsOgImage(item.cover, item.gallery)
    const articlePublished = toIsoDate(rawItem.publish_date, rawItem.created_at)
    const articleModified = toIsoDate(rawItem.updated_at, rawItem.publish_date, rawItem.created_at)

    const jsonLd: Graph = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'NewsArticle',
                '@id': `${articleUrl}#article`,
                headline: item.title.slice(0, 110),
                description: articleDescription,
                articleSection: item.category,
                inLanguage: 'id-ID',
                image: [articleOgImage],
                ...(articlePublished ? { datePublished: articlePublished } : {}),
                ...(articleModified ? { dateModified: articleModified } : {}),
                mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
                isPartOf: { '@id': WEBSITE_ID },
                author: [authorJsonLd(rawItem.author)],
                publisher: {
                    '@type': 'Organization',
                    '@id': ORGANIZATION_ID,
                    name: SITE_NAME,
                    logo: { '@type': 'ImageObject', url: LOGO_URL },
                },
            },
            breadcrumbList([
                { name: 'Berita', path: '/berita' },
                { name: item.title, path: `/berita/${rawItem.slug || paramSlug}` },
            ]),
        ],
    }

    return (
        <div className="w-full mk-bg-light min-h-screen font-sans selection:bg-[var(--mk-yellow)] selection:text-[var(--mk-ink)]">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
            />

            <div className="bg-[var(--mk-maroon-deep)] pt-28 sm:pt-36 pb-32 sm:pb-40 relative z-0 border-b-4 border-[var(--mk-yellow)] overflow-hidden">
                <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, var(--mk-yellow) 1.5px, transparent 1.5px)', backgroundSize: '24px 24px' }}></div>
                <div className="relative max-w-5xl mx-auto px-4 sm:px-6">
                    <div className="flex flex-wrap items-center gap-2 text-[10px] sm:text-xs font-black text-white/80 uppercase tracking-widest font-display mb-8">
                        <Link href="/" className="hover:text-[var(--mk-yellow)] transition-colors border-b-2 border-transparent hover:border-[var(--mk-yellow)] pb-0.5">Beranda</Link>
                        <span className="text-[var(--mk-orange)]">/</span>
                        <Link href="/berita" className="hover:text-[var(--mk-yellow)] transition-colors border-b-2 border-transparent hover:border-[var(--mk-yellow)] pb-0.5">Berita</Link>
                        <span className="text-[var(--mk-orange)]">/</span>
                        <span className="text-[var(--mk-yellow)] truncate max-w-[120px] xs:max-w-[200px] sm:max-w-xs">{item.title}</span>
                    </div>

                    <h1 className="text-3xl xs:text-4xl sm:text-5xl lg:text-6xl font-black text-white leading-[1.1] sm:leading-[1.1] tracking-tight font-display drop-shadow-[2px_2px_0_var(--mk-ink)] max-w-4xl">
                        {item.title}
                    </h1>
                </div>
            </div>

            <article className="max-w-5xl mx-auto px-4 sm:px-6 -mt-20 sm:-mt-24 relative z-10 mb-16 sm:mb-24">
                <div className="bg-white border-2 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] sm:shadow-[12px_12px_0_var(--mk-ink)] rounded-2xl sm:rounded-3xl p-5 sm:p-8 lg:p-12">

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 sm:mb-10 pb-6 sm:pb-8 border-b-2 border-dashed border-[var(--mk-ink)]/30">
                        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                            <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-[var(--mk-ink)] bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)] px-3 py-1.5 rounded-lg font-display">
                                {item.category}
                            </span>

                            <div className="flex flex-wrap items-center gap-4 text-[10px] sm:text-xs text-[var(--mk-ink)] font-bold uppercase tracking-wider font-display">
                                {item.publishDate && (
                                    <span className="flex items-center gap-1.5">
                                        <Newspaper className="w-4 h-4 text-[var(--mk-orange)]" />
                                        <span className="opacity-60">Rilis:</span> <span>{item.publishDate}</span>
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center gap-2 text-[10px] sm:text-xs text-[var(--mk-ink)] font-black uppercase tracking-wider font-display bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] px-3 py-1.5 rounded-lg">
                            <User className="w-4 h-4 text-[var(--mk-maroon)]" />
                            Oleh: {item.author}
                        </div>
                    </div>

                    {item.cover && (
                        <div className="w-full aspect-[4/3] sm:aspect-[16/9] bg-[var(--mk-ink)] mb-8 sm:mb-12 overflow-hidden rounded-xl border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] relative group">
                            <Image
                                src={item.cover}
                                unoptimized={!isOptimizableImage(item.cover)}
                                alt={item.title}
                                fill
                                sizes="(max-width: 1024px) 100vw, 1024px"
                                className="object-cover transition-all duration-500 grayscale-0 lg:grayscale group-hover:grayscale-0"
                                priority
                            />
                        </div>
                    )}

                    {isPwmu ? (
                        <div className="mb-10 sm:mb-12">
                            <span className="inline-block mb-4 text-[10px] sm:text-xs font-black uppercase tracking-widest text-[var(--mk-ink)] bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] px-3 py-1.5 rounded-lg font-display">
                                Ringkasan
                            </span>
                            <p className="text-base sm:text-lg leading-[1.8] text-[var(--mk-ink)] font-medium whitespace-pre-line">
                                {pwmuSummary}
                            </p>
                            <a
                                href={item.pwmuUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-8 w-full sm:w-auto inline-flex items-center justify-center bg-[var(--mk-orange)] text-white border-2 border-[var(--mk-ink)] px-6 sm:px-10 py-4 text-sm sm:text-base font-black tracking-widest uppercase rounded-xl shadow-[4px_4px_0_var(--mk-ink)] hover:translate-y-1 hover:translate-x-1 hover:shadow-none transition-all font-display"
                            >
                                Baca Selengkapnya di PWMU.CO
                                <ExternalLink className="w-4 h-4 sm:w-5 sm:h-5 ml-2" />
                            </a>
                        </div>
                    ) : (
                        <div className="prose prose-sm sm:prose-base lg:prose-lg max-w-none mb-12 sm:mb-16 text-[var(--mk-ink)] leading-relaxed whitespace-pre-line font-medium selection:bg-[var(--mk-orange)] selection:text-white">
                            <p className="leading-[1.8] sm:leading-[1.8]">{item.content}</p>
                        </div>
                    )}

                    {!isPwmu && item.gallery.length > 0 && (
                        <div className="mb-12 sm:mb-16 pt-8 border-t-2 border-dashed border-[var(--mk-ink)]/30">
                            <h3 className="text-lg sm:text-xl font-black font-display text-[var(--mk-ink)] uppercase mb-6 flex items-center gap-2 tracking-tight">
                                <ImageIcon className="w-5 h-5 text-[var(--mk-orange)]" />
                                Galeri Dokumentasi
                            </h3>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
                                {item.gallery.map((imgUrl: string, index: number) => (
                                    <div key={index} className="aspect-square relative bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] rounded-xl overflow-hidden shadow-[4px_4px_0_var(--mk-ink)] hover:-translate-y-1 hover:shadow-[6px_6px_0_var(--mk-orange)] transition-all cursor-pointer">
                                        <Image
                                            src={imgUrl}
                                            unoptimized={!isOptimizableImage(imgUrl)}
                                            alt={`Galeri ${index + 1} - ${item.title}`}
                                            fill
                                            sizes="(max-width: 768px) 50vw, 33vw"
                                            className="object-cover hover:scale-110 transition-transform duration-500"
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {item.pwmuUrl && !isPwmu && (
                        <div className="bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] p-5 sm:p-8 rounded-2xl flex flex-col sm:flex-row items-center sm:items-start gap-5 sm:gap-6 justify-between border-dashed">
                            <div className="text-center sm:text-left">
                                <h4 className="font-black font-display text-[var(--mk-ink)] uppercase tracking-wider text-sm sm:text-base mb-1.5">Baca di Portal Resmi</h4>
                                <p className="text-xs sm:text-sm text-[var(--mk-ink)]/70 font-medium">
                                    Berita ini juga dipublikasikan secara resmi di portal PWMU Jawa Timur.
                                </p>
                            </div>
                            <a
                                href={item.pwmuUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full sm:w-auto inline-flex items-center justify-center bg-[var(--mk-orange)] text-white border-2 border-[var(--mk-ink)] px-6 sm:px-8 py-3.5 text-xs sm:text-sm font-black tracking-widest uppercase rounded-xl shadow-[4px_4px_0_var(--mk-ink)] hover:translate-y-1 hover:translate-x-1 hover:shadow-none transition-all font-display shrink-0"
                            >
                                Buka PWMU.CO
                                <ExternalLink className="w-4 h-4 ml-2" />
                            </a>
                        </div>
                    )}

                    <WhatsAppChannelCta />
                </div>
            </article>

            {related.length > 0 && (
                <section className="bg-[var(--mk-maroon-deep)] border-t-4 border-[var(--mk-yellow)] py-16 sm:py-24 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-[var(--mk-maroon)] rounded-full blur-3xl opacity-20 -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>

                    <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10 sm:mb-12">
                            <h3 className="text-2xl sm:text-4xl font-black text-white uppercase tracking-tight font-display flex items-center gap-3">
                                <div className="w-6 sm:w-10 h-[2px] bg-[var(--mk-orange)]"></div>
                                Berita Lainnya
                            </h3>
                            <Link
                                href="/berita"
                                className="inline-flex items-center justify-center gap-2 bg-white text-[var(--mk-ink)] border-2 border-[var(--mk-ink)] px-5 py-2.5 text-[10px] sm:text-xs font-black tracking-widest uppercase rounded-xl shadow-[4px_4px_0_var(--mk-ink)] hover:bg-[var(--mk-yellow)] hover:translate-y-0.5 hover:translate-x-0.5 hover:shadow-[2px_2px_0_var(--mk-ink)] transition-all font-display"
                            >
                                Lihat Semua
                                <ChevronRight className="w-4 h-4" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                            {related.map(r => {
                                const targetUrl = `/berita/${r.slug}`
                                const isExternal = r.newsType === 'pwmu'

                                return (
                                    <Link
                                        key={r.id}
                                        href={targetUrl}
                                        className="group cursor-pointer flex flex-col h-full bg-white border-2 border-[var(--mk-ink)] rounded-2xl overflow-hidden shadow-[4px_4px_0_var(--mk-ink)] sm:shadow-[6px_6px_0_var(--mk-ink)] hover:shadow-[6px_6px_0_var(--mk-orange)] md:hover:shadow-[8px_8px_0_var(--mk-orange)] hover:-translate-y-1.5 transition-all duration-300"
                                    >
                                        <div className="relative aspect-[4/3] overflow-hidden bg-[var(--mk-ink)] border-b-2 border-[var(--mk-ink)]">
                                            {r.cover ? (
                                                <Image
                                                    src={r.cover}
                                                    unoptimized={!isOptimizableImage(r.cover)}
                                                    alt={r.title}
                                                    fill
                                                    sizes="(max-width: 768px) 100vw, 33vw"
                                                    className="object-cover transition-all duration-500 grayscale-0 lg:grayscale group-hover:grayscale-0"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center bg-gray-100">
                                                    <Newspaper className="w-10 h-10 text-[var(--mk-ink)]/20" />
                                                </div>
                                            )}
                                            <div className="absolute top-3 left-3 bg-[var(--mk-yellow)] text-[var(--mk-ink)] border-2 border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)] text-[10px] sm:text-[11px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md font-display">
                                                {r.category}
                                            </div>

                                            {isExternal && (
                                                <div className="absolute top-3 right-3 bg-blue-600 text-white border-2 border-blue-900 shadow-[2px_2px_0_currentColor] text-[10px] sm:text-[11px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md font-display flex items-center gap-1">
                                                    <LinkIcon className="w-3 h-3" /> PWMU.CO
                                                </div>
                                            )}
                                        </div>

                                        <div className="p-4 sm:p-5 lg:p-6 flex flex-col flex-grow relative bg-white mk-bg-light">
                                            <div className="text-[10px] sm:text-[11px] text-[var(--mk-ink)]/60 font-black uppercase tracking-widest mb-2.5 flex items-center gap-1.5 font-display">
                                                <Calendar className="w-3.5 h-3.5 text-[var(--mk-orange)]" />
                                                <span>Rilis: {r.publishDate || '-'}</span>
                                            </div>
                                            <h4 className="font-black font-display text-[var(--mk-ink)] text-lg sm:text-xl leading-tight mb-3 group-hover:text-[var(--mk-orange)] transition-colors uppercase tracking-tight line-clamp-2">
                                                {r.title}
                                            </h4>
                                            <p className="text-xs sm:text-sm text-[var(--mk-ink)] font-medium leading-relaxed line-clamp-2 opacity-80">
                                                {r.excerpt}
                                            </p>
                                        </div>
                                    </Link>
                                )
                            })}
                        </div>
                    </div>
                </section>
            )}
        </div>
    )
}