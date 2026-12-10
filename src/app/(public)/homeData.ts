import type { SupabaseClient } from '@supabase/supabase-js'
import { isAgendaCompleted } from '../../lib/agendaStatus'

// Data beranda: dipakai server (HTML awal, untuk SEO) dan browser (penyegaran setelah dimuat).

// Pertanyaan umum di beranda (juga dipakai untuk data terstruktur FAQPage).
export const faqData = [
    {
        id: 1,
        question: "Apa itu IMM Kaizen?",
        answer: "IMM Komisariat Kaizen adalah organisasi pergerakan mahasiswa Islam di bawah naungan Ikatan Mahasiswa Muhammadiyah yang berada di Universitas Muhammadiyah Surabaya."
    },
    {
        id: 2,
        question: "Bagaimana cara bergabung menjadi anggota?",
        answer: "Anda dapat mengikuti kegiatan Darul Arqam Dasar (DAD) yang rutin kami selenggarakan setiap tahun ajaran baru sebagai gerbang utama pengkaderan."
    },
    {
        id: 3,
        question: "Siapa saja yang bisa bergabung?",
        answer: "Seluruh mahasiswa muslim yang terdaftar aktif di Universitas Muhammadiyah Surabaya dapat bergabung dan berproses bersama kami."
    }
]

export interface Agenda {
    id: string | number
    title: string
    date: string
    month: string
    location: string
    time: string
    image_url?: string
    is_completed?: boolean
}

export interface News {
    id: string | number
    slug: string
    title: string
    excerpt: string
    cover: string
    category: string
    publishDate: string
    pwmuUrl: string
    /** Berita PWMU langsung menuju artikel di pwmu.co; berita internal ke /berita/<slug>. */
    href: string
    isExternal: boolean
}

export interface BPH {
    id: string | number
    name: string
    position: string
    photo: string
}

export interface HomeData {
    news: News[]
    agendas: Agenda[]
    bph: BPH[]
}

type NewsRow = {
    id: string | number
    slug?: string | null
    title?: string | null
    excerpt?: string | null
    content?: string | null
    cover?: string | null
    category?: string | null
    publish_date?: string | null
    created_at?: string | null
    pwmu_url?: string | null
    news_type?: string | null
}

function toNews(row: NewsRow): News {
    const slug = row.slug || String(row.id)
    const pwmuUrl = row.pwmu_url || ''
    const isPwmu = (row.news_type || (pwmuUrl ? 'pwmu' : 'internal')) === 'pwmu' && Boolean(pwmuUrl)
    const plain = (row.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    return {
        id: row.id,
        slug,
        title: row.title || '',
        excerpt: row.excerpt || (plain ? plain.slice(0, 160) : ''),
        cover: row.cover || '',
        category: row.category || 'Organisasi',
        publishDate: row.publish_date || '',
        pwmuUrl,
        href: isPwmu ? pwmuUrl : `/berita/${slug}`,
        isExternal: isPwmu,
    }
}

const BPH_ORDER: Record<string, number> = { 'Ketua Umum': 1, 'Sekretaris Umum': 2, 'Bendahara Umum': 3 }

export async function loadHomeData(supabase: SupabaseClient): Promise<Partial<HomeData>> {
    const [news, agendas, bph] = await Promise.all([
        supabase
            .from('news')
            .select('id, slug, title, excerpt, content, cover, category, publish_date, created_at, pwmu_url, news_type')
            .eq('status', 'published')
            .order('created_at', { ascending: false })
            .limit(3),
        supabase.from('agendas').select('*'),
        supabase
            .from('pengurus')
            .select('id, name, position, photo')
            .in('position', Object.keys(BPH_ORDER)),
    ])

    const result: Partial<HomeData> = {}
    if (!news.error && news.data) result.news = (news.data as NewsRow[]).map(toNews)
    // Agenda selesai disembunyikan untuk semua pengunjung (kolom agendas.is_completed).
    if (!agendas.error && agendas.data) {
        result.agendas = (agendas.data as Agenda[]).filter(item => !isAgendaCompleted(item))
    }
    if (!bph.error && bph.data) {
        result.bph = [...(bph.data as BPH[])].sort(
            (a, b) => (BPH_ORDER[a.position] || 4) - (BPH_ORDER[b.position] || 4)
        )
    }
    return result
}
