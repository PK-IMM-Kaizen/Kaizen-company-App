import Image from 'next/image'
import { SITE_NAME } from '../../lib/seo'
import { BRAND_LOGO_SRC } from '../../lib/brand'

// Loading bermerek untuk halaman publik (dipakai lewat loading.tsx). Tanpa JavaScript: semua animasi CSS di feed.css (bagian 12).
// Muncul dengan jeda singkat (CSS animation-delay) agar navigasi cepat tidak berkedip; konten asli tidak ditunda.
export default function BrandLoader({ label = 'Mempersiapkan halaman...' }: { label?: string }) {
    return (
        <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="mk-loader mk-public mk-dark mk-bg-dark relative flex min-h-[100svh] w-full items-center justify-center overflow-hidden px-6"
        >
            <div aria-hidden="true" className="mk-decor">
                <div className="mk-halftone mk-halftone--bl opacity-20"></div>
                <div className="mk-star mk-star--lg mk-star--spin -right-10 top-16 opacity-20"></div>
            </div>

            <div className="relative z-10 flex flex-col items-center text-center">
                <div className="mk-loader__logo">
                    <Image
                        src={BRAND_LOGO_SRC}
                        alt=""
                        width={512}
                        height={512}
                        unoptimized
                        priority
                        className="mk-loader__breathe h-24 w-24 object-contain sm:h-28 sm:w-28 lg:h-32 lg:w-32"
                    />
                </div>

                <p className="mk-loader__name mt-6 font-display text-xl font-extrabold uppercase tracking-[0.08em] text-white sm:text-2xl">
                    {SITE_NAME}
                </p>
                <p className="mk-loader__sub mt-1.5 text-xs font-medium text-white/75 sm:text-sm">
                    Fakultas Teknik · Universitas Muhammadiyah Surabaya
                </p>

                <div className="mk-loader__track mt-8" aria-hidden="true">
                    <span className="mk-loader__bar"></span>
                </div>
                <p className="mk-loader__sub mt-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--mk-yellow)]">
                    {label}
                </p>
            </div>
        </div>
    )
}
