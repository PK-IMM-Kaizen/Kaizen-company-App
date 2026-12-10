import { createClient } from '@supabase/supabase-js'
import type { FAQPage, WithContext } from 'schema-dts'
import JsonLd from '../../components/common/JsonLd'
import HomeClient from './HomeClient'
import { faqData, loadHomeData, type HomeData } from './homeData'

// HTML beranda dibuat di server (berita, agenda, pengurus ikut terbaca mesin pencari),
// diperbarui paling lambat setiap 5 menit; browser tetap menyegarkan data setelah dimuat.
export const revalidate = 300

async function getInitialData(): Promise<Partial<HomeData>> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) return {}
    try {
        return await loadHomeData(createClient(url, key))
    } catch {
        return {}
    }
}

const faqJsonLd: WithContext<FAQPage> = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqData.map(f => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
}

export default async function HomePage() {
    const initialData = await getInitialData()
    return (
        <>
            <JsonLd data={faqJsonLd} />
            <HomeClient initialData={initialData} />
        </>
    )
}
