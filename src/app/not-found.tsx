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
        <main className="mk-public w-full mk-bg-light min-h-screen flex flex-col items-center justify-center px-4 py-28 font-sans">
            <div className="bg-white border-2 border-[var(--mk-ink)] shadow-[8px_8px_0_var(--mk-ink)] rounded-3xl p-10 sm:p-14 text-center max-w-2xl w-full">
                <p className="text-6xl font-black font-display text-[var(--mk-maroon)] mb-4">404</p>
                <h1 className="text-2xl sm:text-3xl font-black font-display text-[var(--mk-ink)] uppercase tracking-tight mb-4">
                    Halaman tidak ditemukan
                </h1>
                <p className="text-[var(--mk-ink)]/70 font-medium mb-8 text-sm sm:text-base">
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
        </main>
    )
}
