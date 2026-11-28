import type { Metadata } from 'next'
import PublicShell from './PublicShell'
import { SITE_DEFAULT_TITLE, SITE_DESCRIPTION, buildMetadata } from '../../lib/seo'

export const metadata: Metadata = {
    ...buildMetadata({
        title: SITE_DEFAULT_TITLE,
        description: SITE_DESCRIPTION,
        path: '/',
        keywords: ['Beranda PK IMM Kaizen', 'Kaderisasi IMM UMSURA', 'Organisasi Mahasiswa Teknik'],
    }),
    title: {
        absolute: SITE_DEFAULT_TITLE,
    },
}

export default function PublicLayout({ children }: { children: React.ReactNode }) {
    return <PublicShell>{children}</PublicShell>
}
