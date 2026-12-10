import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { NO_STORE, requireDashboardUser } from '../../../../lib/apiAuth'

// Dipanggil dashboard Berita setelah berita disimpan/dihapus, supaya halaman publik
// (yang di-cache hingga 5 menit) langsung menampilkan perubahan pada kunjungan berikutnya.
export async function POST(request: Request) {
    const auth = await requireDashboardUser(request, { mutation: true })
    if (auth.error) return auth.error

    revalidatePath('/')
    revalidatePath('/berita')
    revalidatePath('/berita/[id]', 'page')
    revalidatePath('/sitemap.xml')

    return NextResponse.json({ revalidated: true }, { headers: NO_STORE })
}
