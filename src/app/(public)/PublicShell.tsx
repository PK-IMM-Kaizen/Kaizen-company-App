'use client'

import { usePathname } from 'next/navigation'
import Navbar from '../../components/common/Navbar'
import Footer from '../../components/common/Footer'
import MaintenanceGuard from '../../components/common/MaintenanceGuard'
import NavProgress from '../../components/common/NavProgress'

export default function PublicShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const hideNavFooter = pathname.startsWith('/daftar-dad') || pathname.startsWith('/aspirasi')

    if (hideNavFooter) {
        return (
            <MaintenanceGuard>
                <NavProgress />
                <div className="mk-public">{children}</div>
            </MaintenanceGuard>
        )
    }

    return (
        <MaintenanceGuard>
            <div className="mk-public min-h-screen flex flex-col bg-[var(--background)]">
                <NavProgress />
                <Navbar />
                <main className="flex-1 w-full flex flex-col">
                    {children}
                </main>
                <Footer />
            </div>
        </MaintenanceGuard>
    )
}
