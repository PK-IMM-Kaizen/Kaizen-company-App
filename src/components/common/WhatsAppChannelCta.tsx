'use client'

import { FaWhatsapp } from 'react-icons/fa'
import { WHATSAPP_CHANNEL_URL } from '../../lib/brand'

// Client component karena ikon react-icons memakai React context (tidak bisa dirender di Server Component).
export default function WhatsAppChannelCta() {
    return (
        <div className="mt-6 sm:mt-8 bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] p-5 sm:p-8 rounded-2xl flex flex-col sm:flex-row items-center sm:items-start gap-5 sm:gap-6 justify-between">
            <div className="text-center sm:text-left">
                <h4 className="font-black font-display text-[var(--mk-ink)] uppercase tracking-wider text-sm sm:text-base mb-1.5">
                    Dapatkan Informasi Terbaru
                </h4>
                <p className="text-xs sm:text-sm text-[var(--mk-ink)]/70 font-medium">
                    Ikuti WhatsApp Channel IMM Kaizen untuk kabar kegiatan dan informasi organisasi.
                </p>
            </div>
            <a
                href={WHATSAPP_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[var(--mk-yellow)] text-[var(--mk-ink)] border-2 border-[var(--mk-ink)] px-6 sm:px-8 py-3.5 text-xs sm:text-sm font-black tracking-widest uppercase rounded-xl shadow-[4px_4px_0_var(--mk-ink)] hover:translate-y-1 hover:translate-x-1 hover:shadow-none transition-all font-display shrink-0"
            >
                <FaWhatsapp aria-hidden="true" className="w-4 h-4 sm:w-5 sm:h-5" />
                Ikuti Channel
            </a>
        </div>
    )
}
