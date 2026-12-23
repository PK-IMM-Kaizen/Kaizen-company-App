import BrandLoader from '../../../components/common/BrandLoader'

// Fallback saat segmen ini dirender ulang di server (mis. setelah revalidate). Tidak dipasang di (public)/ atau berita/
// karena streaming dari loading.tsx membuat notFound() di berita/[id] mengembalikan status 200, bukan 404.
export default function Loading() {
    return <BrandLoader label="Memuat data pengurus..." />
}
