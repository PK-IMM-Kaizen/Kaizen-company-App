'use client'

import { useState, useEffect, useMemo } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'
import { Wrench, Home, Phone, Megaphone } from 'lucide-react'
import {
    DEFAULT_WEB_SETTINGS,
    isPathUnderMaintenance,
    mergeWebSettings,
    type WebSettings,
} from '../../lib/webSettings'

export default function MaintenanceGuard({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const [settings, setSettings] = useState<WebSettings>(DEFAULT_WEB_SETTINGS)

    const supabase = useMemo(
        () =>
            createBrowserClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
            ),
        []
    )

    useEffect(() => {
        let active = true

        const fetchWebSettings = async () => {
            try {
                const { data, error } = await supabase
                    .from('site_settings')
                    .select('value')
                    .eq('key', 'web_settings')
                    .maybeSingle()

                if (!error && data?.value && active) {
                    setSettings(mergeWebSettings(data.value))
                }
            } catch {
                // Keep default active settings if table/network unavailable
            }
        }

        fetchWebSettings()

        return () => {
            active = false
        }
    }, [supabase, pathname])

    const isMaintenance = isPathUnderMaintenance(pathname, settings)
    const canGoHome = !settings.globalMaintenance && settings.pages['/'] !== false && pathname !== '/'
    const cleanWa = settings.whatsappNumber.replace(/\D/g, '')

    return (
        <>
            {!isMaintenance && settings.announcementEnabled && settings.announcementText.trim() && (
                <div className="w-full bg-[var(--mk-yellow)] text-[var(--mk-ink)] border-b-2 border-[var(--mk-ink)] px-4 py-2 text-center text-xs font-bold font-display flex items-center justify-center gap-2 z-40">
                    <Megaphone className="w-3.5 h-3.5 shrink-0" />
                    <span>{settings.announcementText}</span>
                </div>
            )}

            {children}

            {isMaintenance && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="maintenance-modal-title"
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 select-none"
                >
                    <div className="bg-white text-[var(--mk-ink)] border-4 border-[var(--mk-ink)] rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-[10px_10px_0_var(--mk-yellow)] text-center space-y-5 relative overflow-hidden">
                        <div className="h-2 w-full bg-gradient-to-r from-[#C8102E] via-[#E07B1A] to-[#F5C400] absolute top-0 left-0" />

                        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#C8102E]/10 border-2 border-[#C8102E] flex items-center justify-center text-[#C8102E] shadow-[4px_4px_0_var(--mk-ink)]">
                            <Wrench className="w-8 h-8 stroke-[2.5px]" />
                        </div>

                        <div className="space-y-2">
                            <span className="inline-block px-3 py-1 rounded-full bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] text-[10px] font-black uppercase tracking-widest font-display">
                                Mode Pemeliharaan
                            </span>
                            <h2
                                id="maintenance-modal-title"
                                className="text-xl sm:text-2xl font-black uppercase tracking-tight font-display text-[var(--mk-ink)]"
                            >
                                {settings.maintenanceTitle}
                            </h2>
                            <p className="text-xs sm:text-sm text-[var(--mk-ink)]/80 font-medium leading-relaxed">
                                {settings.maintenanceMessage}
                            </p>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 pt-2">
                            {canGoHome && (
                                <Link
                                    href="/"
                                    className="flex-1 py-3 px-4 bg-[var(--mk-ink)] text-white text-xs font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] hover:bg-[#C8102E] transition-colors flex items-center justify-center gap-2 font-display"
                                >
                                    <Home className="w-4 h-4" /> Beranda
                                </Link>
                            )}

                            {settings.showWhatsappSupport && cleanWa && (
                                <a
                                    href={`https://wa.me/${cleanWa}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 py-3 px-4 bg-green-600 text-white text-xs font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] hover:bg-green-700 transition-colors flex items-center justify-center gap-2 font-display"
                                >
                                    <Phone className="w-4 h-4" /> Hubungi Admin
                                </a>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
