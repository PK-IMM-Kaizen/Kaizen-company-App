'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { BRAND_LOGO_SRC } from '../../lib/brand'

// Garis progres navigasi untuk halaman publik. Tidak ada persentase palsu: bar bersifat indeterminate.
// Hanya tampil bila navigasi > SHOW_DELAY (tidak berkedip saat halaman sudah di-prefetch),
// selesai saat pathname berubah, dan dipaksa berhenti setelah MAX_WAIT agar tidak pernah tertahan.
const SHOW_DELAY = 150
const MAX_WAIT = 12000

export default function NavProgress() {
    const pathname = usePathname()
    // Pathname saat link diklik; navigasi dianggap selesai begitu pathname berubah
    // (berhasil, error/404, atau back) — tanpa setState di effect.
    const [from, setFrom] = useState<string | null>(null)
    const [visible, setVisible] = useState(false)
    const [prevPath, setPrevPath] = useState(pathname)
    // Pola "adjust state during render" (React docs): reset saat pathname berubah,
    // supaya kembali ke halaman asal lewat tombol back tidak memicu bar lagi.
    if (prevPath !== pathname) {
        setPrevPath(pathname)
        setFrom(null)
    }
    const pending = from !== null && from === pathname

    // Hangatkan cache logo saat browser idle agar BrandLoader langsung menampilkan logo.
    useEffect(() => {
        const warm = () => { new Image().src = BRAND_LOGO_SRC }
        if ('requestIdleCallback' in window) {
            const id = requestIdleCallback(warm)
            return () => cancelIdleCallback(id)
        }
        const t = setTimeout(warm, 2000)
        return () => clearTimeout(t)
    }, [])

    useEffect(() => {
        const onClick = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            const a = (e.target as Element | null)?.closest?.('a')
            if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return
            const url = new URL(a.href, location.href)
            if (url.origin !== location.origin || url.pathname === location.pathname) return
            setVisible(false)
            setFrom(location.pathname)
        }
        document.addEventListener('click', onClick, true)
        return () => document.removeEventListener('click', onClick, true)
    }, [])

    useEffect(() => {
        if (!pending) return
        const show = setTimeout(() => setVisible(true), SHOW_DELAY)
        const stop = setTimeout(() => setFrom(null), MAX_WAIT)
        return () => {
            clearTimeout(show)
            clearTimeout(stop)
        }
    }, [pending])

    if (!pending || !visible) return null
    return (
        <div role="status" aria-live="polite" className="mk-navprogress">
            <span className="mk-navprogress__bar" aria-hidden="true"></span>
            <span className="sr-only">Memuat halaman...</span>
        </div>
    )
}
