'use client'

import { usePathname } from 'next/navigation'
import Navbar from '../../components/common/Navbar'
import Footer from '../../components/common/Footer'
import MaintenanceGuard from '../../components/common/MaintenanceGuard'

export default function PublicShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const hideNavFooter = pathname.startsWith('/daftar-dad') || pathname.startsWith('/aspirasi')

    if (hideNavFooter) {
        return <MaintenanceGuard>{children}</MaintenanceGuard>
    }

    return (
        <MaintenanceGuard>
            <div className="min-h-screen flex flex-col bg-[var(--background)]">
                <Navbar />
                <main className="flex-1 w-full flex flex-col">
                    {children}
                </main>
                <Footer />
            </div>
        </MaintenanceGuard>
    )
}
