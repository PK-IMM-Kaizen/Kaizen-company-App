import type { Metadata } from 'next'
import Link from 'next/link'

// Next.js mengirim status 404 + <meta name="robots" content="noindex"> untuk halaman ini,
// sehingga URL yang tidak ada tidak dianggap halaman duplikat/"soft 404" oleh Google.
export const metadata: Metadata = {
    title: 'Halaman Tidak Ditemukan',
    description: 'Halaman yang Anda cari tidak ditemukan di website resmi PK IMM Kaizen.',
    // Jangan mewarisi canonical dari layout induk (mis. /berita).
    alternates: { canonical: null },
}

const links = [
    { href: '/', label: 'Beranda' },
    { href: '/berita', label: 'Berita' },
    { href: '/profil', label: 'Profil' },
    { href: '/kontak', label: 'Kontak' },
]

export default function NotFound() {
    return (
        <main className="mk-public mk-dark mk-bg-dark relative w-full min-h-screen overflow-hidden flex flex-col items-center justify-center px-4 py-20 sm:py-28">
            {/* Pola hero halaman publik: pita maroon-deep melengkung + halftone + bintang brand */}
            <div aria-hidden="true" className="mk-decor">
                <div className="absolute inset-x-0 top-0 h-[45%] bg-[var(--mk-maroon-deep)] mk-curve-bottom border-b-4 border-[var(--mk-yellow)]"></div>
                <div className="mk-halftone mk-halftone--bl opacity-20"></div>
                <div className="mk-star mk-star--lg mk-star--spin -right-8 top-10 opacity-30"></div>
                <div className="mk-star mk-star--sm -left-4 bottom-12 opacity-25"></div>
            </div>

            <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-6 sm:w-8 h-[2px] bg-[var(--mk-orange)]"></div>
                    <span className="mk-chip text-xs md:text-sm">Error 404</span>
                    <div className="w-6 sm:w-8 h-[2px] bg-[var(--mk-orange)]"></div>
                </div>
                <p className="mk-sticker-gradient text-[clamp(5.5rem,30vw,10rem)] tracking-tight relative flex justify-center w-full mb-8 sm:mb-10">
                    <span aria-hidden="true" className="mk-sticker-stroke absolute text-transparent">404</span>
                    <span className="mk-sticker-fill relative text-center">404</span>
                </p>

                <div className="mk-paper w-full text-center">
                    <h1 className="text-2xl sm:text-3xl font-black font-display text-[var(--mk-ink)] uppercase tracking-tight mb-4">
                        Halaman tidak ditemukan
                    </h1>
                    <p className="text-[var(--mk-ink)]/75 font-medium mb-8 text-sm sm:text-base">
                        Halaman atau berita yang kamu cari tidak ada, sudah dipindahkan, atau ditarik dari publikasi.
                    </p>
                    <nav aria-label="Tautan utama" className="flex flex-wrap justify-center gap-3">
                        {links.map(l => (
                            <Link
                                key={l.href}
                                href={l.href}
                                className="bg-[var(--mk-yellow)] text-[var(--mk-ink)] border-2 border-[var(--mk-ink)] px-5 py-2.5 text-xs font-black tracking-widest uppercase rounded-xl shadow-[3px_3px_0_var(--mk-ink)] hover:translate-y-0.5 hover:translate-x-0.5 hover:shadow-none transition-all font-display"
                            >
                                {l.label}
                            </Link>
                        ))}
                    </nav>
                </div>
            </div>
        </main>
    )
}
