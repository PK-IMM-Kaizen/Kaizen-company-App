// Gambar yang boleh lewat image optimizer Next/Vercel (/_next/image): file lokal dan
// Supabase Storage. Host luar (mis. pwmu.co) menolak permintaan dari server Vercel (502),
// jadi gambar dari sana dimuat langsung oleh browser (unoptimized).
const SUPABASE_PUBLIC_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL || ''}/storage/v1/object/public/`

export function isOptimizableImage(src: string | null | undefined): boolean {
    if (!src) return false
    if (src.startsWith('/') && !src.startsWith('//')) return true
    return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && src.startsWith(SUPABASE_PUBLIC_PREFIX)
}
