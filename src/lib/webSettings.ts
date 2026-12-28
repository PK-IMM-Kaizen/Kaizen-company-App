export type PublicPageRoute = {
    path: string
    label: string
    description: string
}

export const PUBLIC_PAGES: PublicPageRoute[] = [
    { path: '/', label: 'Beranda', description: 'Halaman utama website PK IMM Kaizen' },
    { path: '/profil', label: 'Profil Organisasi', description: 'Sejarah, visi, misi, dan data organisasi' },
    { path: '/bidang', label: 'Profil Bidang', description: 'Informasi bidang strategis & program kerja' },
    { path: '/kepengurusan', label: 'Kepengurusan', description: 'Struktur pengurus harian & pimpinan bidang' },
    { path: '/berita', label: 'Berita & Dokumentasi', description: 'Daftar berita publikasi dan halaman detail artikel' },
    { path: '/alumni', label: 'Alumni & Inspirasi', description: 'Daftar alumni dan tokoh inspiratif' },
    { path: '/kaizen-company', label: 'Kaizen Company (Ekowir)', description: 'Katalog produk dan layanan kewirausahaan' },
    { path: '/daftar-dad', label: 'Pendaftaran DAD', description: 'Formulir pendaftaran Darul Arqam Dasar' },
    { path: '/aspirasi', label: 'Kotak Aspirasi', description: 'Formulir aspirasi, kritik, dan saran publik' },
    { path: '/kontak', label: 'Hubungi Kami', description: 'Informasi kontak dan sekretariat' },
    { path: '/twibbon', label: 'Twibbon Resmi', description: 'Generator twibbon kegiatan resmi' },
]

export const ADMIN_DASHBOARD_PAGES: PublicPageRoute[] = [
    { path: '/dashboard', label: 'Dashboard Utama', description: 'Ringkasan statistik dan aktivitas sistem' },
    { path: '/dashboard/daftar-dad', label: 'Pendaftar DAD', description: 'Kelola data dan verifikasi peserta DAD' },
    { path: '/dashboard/aspirasi', label: 'Kotak Aspirasi', description: 'Kelola masukan, kritik, dan saran publik' },
    { path: '/dashboard/alumni', label: 'Data Alumni', description: 'Kelola daftar dan profil alumni' },
    { path: '/dashboard/berita', label: 'Kelola Berita', description: 'Kelola berita internal dan PWMU.CO' },
    { path: '/dashboard/agenda', label: 'Agenda Kegiatan', description: 'Kelola kalender kegiatan organisasi' },
    { path: '/dashboard/kepengurusan', label: 'Kepengurusan', description: 'Kelola struktur pengurus harian & bidang' },
    { path: '/dashboard/bidang', label: 'Profil Bidang', description: 'Kelola informasi bidang strategis' },
    { path: '/dashboard/ekowir', label: 'Produk Ekowir', description: 'Kelola katalog produk Kaizen Company' },
]

export interface WebSettings {
    globalMaintenance: boolean
    pages: Record<string, boolean>
    adminPages: Record<string, boolean>
    maintenanceTitle: string
    maintenanceMessage: string
    showWhatsappSupport: boolean
    whatsappNumber: string
    announcementEnabled: boolean
    announcementText: string
}

export const DEFAULT_WEB_SETTINGS: WebSettings = {
    globalMaintenance: false,
    pages: PUBLIC_PAGES.reduce<Record<string, boolean>>((acc, page) => {
        acc[page.path] = true
        return acc
    }, {}),
    adminPages: ADMIN_DASHBOARD_PAGES.reduce<Record<string, boolean>>((acc, page) => {
        acc[page.path] = true
        return acc
    }, {}),
    maintenanceTitle: 'Halaman Sedang Maintenance',
    maintenanceMessage:
        'Halaman ini sedang dalam pemeliharaan sistem untuk peningkatan layanan. Silakan kembali beberapa saat lagi.',
    showWhatsappSupport: true,
    whatsappNumber: '6289601261250',
    announcementEnabled: false,
    announcementText: '',
}

export function mergeWebSettings(raw: unknown): WebSettings {
    if (!raw || typeof raw !== 'object') {
        return {
            ...DEFAULT_WEB_SETTINGS,
            pages: { ...DEFAULT_WEB_SETTINGS.pages },
            adminPages: { ...DEFAULT_WEB_SETTINGS.adminPages },
        }
    }

    const obj = raw as Partial<WebSettings>
    const mergedPages: Record<string, boolean> = { ...DEFAULT_WEB_SETTINGS.pages }
    if (obj.pages && typeof obj.pages === 'object') {
        for (const page of PUBLIC_PAGES) {
            if (typeof obj.pages[page.path] === 'boolean') {
                mergedPages[page.path] = obj.pages[page.path]
            }
        }
    }

    const mergedAdminPages: Record<string, boolean> = { ...DEFAULT_WEB_SETTINGS.adminPages }
    if (obj.adminPages && typeof obj.adminPages === 'object') {
        for (const page of ADMIN_DASHBOARD_PAGES) {
            if (typeof obj.adminPages[page.path] === 'boolean') {
                mergedAdminPages[page.path] = obj.adminPages[page.path]
            }
        }
    }

    return {
        globalMaintenance: Boolean(obj.globalMaintenance),
        pages: mergedPages,
        adminPages: mergedAdminPages,
        maintenanceTitle:
            typeof obj.maintenanceTitle === 'string' && obj.maintenanceTitle.trim()
                ? obj.maintenanceTitle
                : DEFAULT_WEB_SETTINGS.maintenanceTitle,
        maintenanceMessage:
            typeof obj.maintenanceMessage === 'string' && obj.maintenanceMessage.trim()
                ? obj.maintenanceMessage
                : DEFAULT_WEB_SETTINGS.maintenanceMessage,
        showWhatsappSupport:
            typeof obj.showWhatsappSupport === 'boolean'
                ? obj.showWhatsappSupport
                : DEFAULT_WEB_SETTINGS.showWhatsappSupport,
        whatsappNumber:
            typeof obj.whatsappNumber === 'string' && obj.whatsappNumber.trim()
                ? obj.whatsappNumber
                : DEFAULT_WEB_SETTINGS.whatsappNumber,
        announcementEnabled: Boolean(obj.announcementEnabled),
        announcementText: typeof obj.announcementText === 'string' ? obj.announcementText : '',
    }
}

export function resolveMatchedPublicRoute(pathname: string): string {
    if (pathname === '/' || !pathname) return '/'
    const matched = PUBLIC_PAGES.find(
        p => p.path !== '/' && (pathname === p.path || pathname.startsWith(`${p.path}/`))
    )
    return matched ? matched.path : pathname
}

export function isPathUnderMaintenance(pathname: string, settings: WebSettings): boolean {
    if (settings.globalMaintenance) return true
    const matchedRoute = resolveMatchedPublicRoute(pathname)
    return settings.pages[matchedRoute] === false
}

// Halaman dashboard yang dimatikan untuk role admin (Pengaturan Web -> Akses Role Admin).
// Aturan pencocokan sama dengan dashboard layout. Dipakai proxy agar pembatasan berlaku di server.
export function isAdminPageBlocked(pathname: string, settings: WebSettings): boolean {
    const page = ADMIN_DASHBOARD_PAGES.find(
        p => pathname === p.path || (p.path !== '/dashboard' && pathname.startsWith(`${p.path}/`))
    )
    return Boolean(page && settings.adminPages[page.path] === false)
}
