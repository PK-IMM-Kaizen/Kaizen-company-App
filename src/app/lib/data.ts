export type Page =
    | 'home' | 'profile' | 'management' | 'division' | 'news' | 'news-detail'
    | 'ekowir' | 'alumni' | 'kontak'
    | 'admin-login' | 'admin-overview' | 'admin-organization' | 'admin-management'
    | 'admin-division' | 'admin-news' | 'admin-news-create' | 'admin-ekowir'
    | 'admin-ekowir-create' | 'admin-alumni' | 'admin-users'

export interface NavItem { label: string; page: Page }

export const navItems: NavItem[] = [
    { label: 'Beranda', page: 'home' },
    { label: 'Profil', page: 'profile' },
    { label: 'Kepengurusan', page: 'management' },
    { label: 'Bidang', page: 'division' },
    { label: 'Berita', page: 'news' },
    { label: 'Alumni', page: 'alumni' },
    { label: 'Kontak', page: 'kontak' },
]
