import type { Metadata } from 'next'
import { buildMetadata } from '../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Dashboard Admin',
    description: 'Panel administrasi internal PK IMM Kaizen.',
    path: '/dashboard',
    noIndex: true,
})

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return children
}
