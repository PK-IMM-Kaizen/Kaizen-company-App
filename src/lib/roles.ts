export const DASHBOARD_ROLES = ['admin', 'superadmin'] as const
export type DashboardRole = (typeof DASHBOARD_ROLES)[number]

// Dashboard routes that only a superadmin may open (mirrors allowedRoles in the dashboard layout).
export const SUPERADMIN_ONLY_PATHS = ['/dashboard/organisasi', '/dashboard/users', '/dashboard/pengaturan-web']

export function normalizeRole(raw: unknown): DashboardRole | null {
    if (typeof raw !== 'string') return null
    const role = raw.trim().toLowerCase()
    return (DASHBOARD_ROLES as readonly string[]).includes(role) ? (role as DashboardRole) : null
}

export function isSuperadminOnlyPath(pathname: string): boolean {
    return SUPERADMIN_ONLY_PATHS.some(p => pathname === p || pathname.startsWith(`${p}/`))
}
