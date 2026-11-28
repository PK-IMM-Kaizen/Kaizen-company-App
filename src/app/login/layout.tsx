import type { Metadata } from 'next'
import { buildMetadata } from '../../lib/seo'

export const metadata: Metadata = buildMetadata({
    title: 'Login Admin',
    description: 'Halaman autentikasi pengelola website resmi PK IMM Kaizen.',
    path: '/login',
    noIndex: true,
})

export default function LoginLayout({ children }: { children: React.ReactNode }) {
    return children
}
