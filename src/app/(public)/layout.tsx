import type { Metadata } from 'next'
import PublicShell from './PublicShell'
import { SITE_DEFAULT_TITLE, SITE_DESCRIPTION, SITE_TEMPLATE, buildMetadata } from '../../lib/seo'

export const metadata: Metadata = {
    ...buildMetadata({
        title: SITE_DEFAULT_TITLE,
        description: SITE_DESCRIPTION,
        path: '/',
        keywords: ['Beranda PK IMM Kaizen', 'Kaderisasi IMM UMSURA', 'Organisasi Mahasiswa Teknik'],
    }),
    // template wajib diulang di sini: title.absolute tanpa template memutus template dari root,
    // sehingga judul anak (mis. /profil) tampil tanpa nama organisasi.
    title: {
        absolute: SITE_DEFAULT_TITLE,
        template: SITE_TEMPLATE,
    },
}

export default function PublicLayout({ children }: { children: React.ReactNode }) {
    return <PublicShell>{children}</PublicShell>
}
