import { createClient } from '@supabase/supabase-js'

// Server only: ambil data publik (anon key, tunduk RLS) untuk dimasukkan ke HTML awal halaman.
// null = gagal/tidak tersedia; halaman lalu memuat data di browser seperti sebelumnya.
export async function fetchPublicRows<T>(
    table: string,
    order: { column: string; ascending: boolean }
): Promise<T[] | null> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) return null
    try {
        const { data, error } = await createClient(url, key)
            .from(table)
            .select('*')
            .order(order.column, { ascending: order.ascending })
        return error || !data ? null : (data as T[])
    } catch {
        return null
    }
}
