// Hook resolusi ESM khusus test: memuat Route Handler .ts langsung dengan Node.
// - import relatif tanpa ekstensi dicoba sebagai .ts (seperti resolusi bundler Next.js);
// - klien Supabase (admin dan server) diganti fake di folder ini, jadi tidak ada akses jaringan atau DB.
const FAKES = {
    'supabase/admin': './fake-supabase-admin.mjs',
    'supabase/server': './fake-supabase-server.mjs',
}

export async function resolve(specifier, context, next) {
    if (specifier === 'next/server') return next('next/server.js', context)
    if (specifier.startsWith('.')) {
        for (const [suffix, file] of Object.entries(FAKES)) {
            if (specifier.endsWith(suffix)) return { url: new URL(file, import.meta.url).href, shortCircuit: true }
        }
        if (!/\.[cm]?[jt]s$/.test(specifier)) return next(`${specifier}.ts`, context)
    }
    return next(specifier, context)
}
