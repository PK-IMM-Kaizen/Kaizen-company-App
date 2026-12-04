'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'
import Swal from 'sweetalert2'
import {
    Globe,
    Wrench,
    Sliders,
    Save,
    RefreshCw,
    ShieldAlert,
    CheckCircle2,
    XCircle,
    Megaphone,
    Phone,
    UserPlus,
    Eye,
    ShieldCheck
} from 'lucide-react'
import {
    PUBLIC_PAGES,
    ADMIN_DASHBOARD_PAGES,
    DEFAULT_WEB_SETTINGS,
    mergeWebSettings,
    type WebSettings
} from '../../../../lib/webSettings'

type TabKey = 'pages' | 'admin_pages' | 'maintenance' | 'other'

const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 3000,
    timerProgressBar: true,
    didOpen: (toast) => {
        toast.addEventListener('mouseenter', Swal.stopTimer)
        toast.addEventListener('mouseleave', Swal.resumeTimer)
    }
})

function ToggleSwitch({
    checked,
    onChange,
    disabled = false,
    label
}: {
    checked: boolean
    onChange: (next: boolean) => void
    disabled?: boolean
    label: string
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-[var(--mk-ink)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                checked ? 'bg-emerald-500' : 'bg-red-500/80'
            }`}
        >
            <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white border-2 border-[var(--mk-ink)] transition-transform ${
                    checked ? 'translate-x-6' : 'translate-x-0.5'
                }`}
            />
        </button>
    )
}

export default function PengaturanWebPage() {
    const [role, setRole] = useState<string | null>(null)
    const [activeTab, setActiveTab] = useState<TabKey>('pages')
    const [settings, setSettings] = useState<WebSettings>(DEFAULT_WEB_SETTINGS)
    const [isDadOpen, setIsDadOpen] = useState<boolean>(false)
    const [isLoading, setIsLoading] = useState<boolean>(true)
    const [isSaving, setIsSaving] = useState<boolean>(false)

    const supabase = useMemo(
        () =>
            createBrowserClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
            ),
        []
    )

    useEffect(() => {
        const savedRole = localStorage.getItem('userRole')
        setRole(savedRole)
        if (savedRole === 'superadmin') {
            fetchAllSettings()
        } else {
            setIsLoading(false)
        }
    }, [supabase])

    const fetchAllSettings = async () => {
        setIsLoading(true)
        try {
            const { data, error } = await supabase
                .from('site_settings')
                .select('key, value')
                .in('key', ['web_settings', 'is_dad_open'])

            if (error) throw error

            if (data) {
                const webRow = data.find((r: any) => r.key === 'web_settings')
                const dadRow = data.find((r: any) => r.key === 'is_dad_open')
                if (webRow?.value) {
                    setSettings(mergeWebSettings(webRow.value))
                }
                if (dadRow !== undefined) {
                    setIsDadOpen(Boolean(dadRow.value))
                }
            }
        } catch (error: any) {
            Toast.fire({ icon: 'error', title: `Gagal memuat pengaturan web: ${error.message || 'Terjadi kesalahan'}` })
        } finally {
            setIsLoading(false)
        }
    }

    const handleTogglePage = (path: string, active: boolean) => {
        setSettings(prev => ({
            ...prev,
            pages: {
                ...prev.pages,
                [path]: active,
            },
        }))
    }

    const handleSetAllPages = (active: boolean) => {
        const updatedPages: Record<string, boolean> = {}
        for (const page of PUBLIC_PAGES) {
            updatedPages[page.path] = active
        }
        setSettings(prev => ({ ...prev, pages: updatedPages }))
    }

    const handleToggleAdminPage = (path: string, active: boolean) => {
        setSettings(prev => ({
            ...prev,
            adminPages: {
                ...prev.adminPages,
                [path]: active,
            },
        }))
    }

    const handleSetAllAdminPages = (active: boolean) => {
        const updatedAdminPages: Record<string, boolean> = {}
        for (const page of ADMIN_DASHBOARD_PAGES) {
            updatedAdminPages[page.path] = active
        }
        setSettings(prev => ({ ...prev, adminPages: updatedAdminPages }))
    }

    const handleSaveAll = async () => {
        setIsSaving(true)
        try {
            const { error } = await supabase.from('site_settings').upsert([
                { key: 'web_settings', value: settings },
                { key: 'is_dad_open', value: isDadOpen },
            ])

            if (error) throw error

            try {
                await supabase.from('system_logs').insert([
                    {
                        admin_name: 'Super Admin',
                        action: 'memperbarui',
                        target: 'Pengaturan Web & Akses Halaman',
                        type: 'settings',
                    },
                ])
            } catch {
                // Ignore log failure
            }

            Toast.fire({ icon: 'success', title: 'Pengaturan web berhasil disimpan' })
        } catch (error: any) {
            Toast.fire({ icon: 'error', title: `Gagal menyimpan pengaturan: ${error.message}` })
        } finally {
            setIsSaving(false)
        }
    }

    if (role !== null && role !== 'superadmin') {
        return (
            <div className="min-h-[60vh] flex items-center justify-center p-4 font-sans">
                <div className="bg-[var(--card)] border-2 border-[var(--border-strong)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-[6px_6px_0_var(--surface-2)] text-center space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 border-2 border-red-500/30 flex items-center justify-center text-red-600">
                        <ShieldAlert className="w-7 h-7 stroke-[2.5px]" />
                    </div>
                    <h2 className="text-lg font-black text-[var(--text-primary)] font-display uppercase tracking-tight">
                        Akses Ditolak
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium leading-relaxed">
                        Halaman Pengaturan Web hanya dapat diakses oleh pengguna dengan role <strong>Super Admin</strong>.
                    </p>
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center justify-center py-2.5 px-5 bg-[var(--primary)] text-white text-xs font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] shadow-[3px_3px_0_var(--mk-ink)] font-display"
                    >
                        Kembali ke Dashboard
                    </Link>
                </div>
            </div>
        )
    }

    const activePagesCount = PUBLIC_PAGES.filter(p => settings.pages[p.path] !== false).length
    const activeAdminPagesCount = ADMIN_DASHBOARD_PAGES.filter(p => settings.adminPages[p.path] !== false).length

    return (
        <div className="space-y-6 font-sans animate-in fade-in duration-300">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] relative overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-[var(--primary)] via-[var(--accent)] to-[var(--accent-light)] absolute top-0 left-0" />
                <div>
                    <h2 className="text-lg sm:text-xl font-black text-[var(--text-primary)] font-display uppercase tracking-tight flex items-center gap-2.5">
                        <Globe className="w-5 h-5 text-[var(--primary)] stroke-[2.5px]" />
                        Pengaturan Web
                        <span className="bg-[var(--primary)]/10 border-2 border-[var(--primary)] text-[var(--primary)] text-[10px] px-2.5 py-1 rounded-lg font-black tracking-widest uppercase">
                            Super Admin
                        </span>
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1.5 font-medium ml-7">
                        Atur akses halaman publik, mode maintenance, dan konfigurasi situs lainnya
                    </p>
                </div>
                <div className="flex flex-wrap gap-3 w-full lg:w-auto items-center">
                    <button
                        type="button"
                        onClick={fetchAllSettings}
                        disabled={isLoading || isSaving}
                        className="h-[46px] w-[46px] flex items-center justify-center bg-[var(--surface)] border-2 border-[var(--border-strong)] text-[var(--text-primary)] hover:text-[var(--primary)] hover:border-[var(--primary)] rounded-xl transition-all cursor-pointer shadow-[3px_3px_0_rgba(0,0,0,0.05)] hover:-translate-y-0.5 disabled:opacity-50"
                        title="Segarkan Pengaturan"
                    >
                        <RefreshCw className={`w-4 h-4 stroke-[2.5px] ${isLoading ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                        type="button"
                        onClick={handleSaveAll}
                        disabled={isLoading || isSaving}
                        className="flex-1 lg:flex-none h-[46px] px-5 bg-[var(--primary)] text-white text-xs font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] shadow-[3px_3px_0_var(--mk-ink)] hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 cursor-pointer font-display disabled:opacity-50 disabled:hover:translate-y-0"
                    >
                        {isSaving ? <RefreshCw className="w-4 h-4 animate-spin stroke-[2.5px]" /> : <Save className="w-4 h-4 stroke-[2.5px]" />}
                        {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
                    </button>
                </div>
            </div>

            <div className="flex flex-wrap gap-2.5 bg-[var(--card)] p-2.5 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)]">
                {[
                    { key: 'pages' as const, label: 'Akses Halaman Publik', icon: Globe },
                    { key: 'admin_pages' as const, label: 'Akses Role Admin', icon: ShieldCheck },
                    { key: 'maintenance' as const, label: 'Tampilan Maintenance', icon: Wrench },
                    { key: 'other' as const, label: 'Pengaturan Lainnya', icon: Sliders },
                ].map(tab => {
                    const Icon = tab.icon
                    const isActive = activeTab === tab.key
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveTab(tab.key)}
                            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border-2 transition-all flex items-center justify-center gap-2 cursor-pointer font-display ${
                                isActive
                                    ? 'bg-[var(--primary)] text-white border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)]'
                                    : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border-strong)] hover:border-[var(--primary)] hover:text-[var(--primary)]'
                            }`}
                        >
                            <Icon className="w-4 h-4 stroke-[2.5px]" />
                            {tab.label}
                        </button>
                    )
                })}
            </div>

            {isLoading ? (
                <div className="bg-[var(--card)] rounded-2xl border-2 border-[var(--border-strong)] p-16 text-center text-[var(--text-muted)] font-display text-xs font-black uppercase tracking-widest flex flex-col items-center justify-center gap-3">
                    <RefreshCw className="w-6 h-6 animate-spin text-[var(--primary)] stroke-[2.5px]" />
                    Memuat pengaturan web...
                </div>
            ) : (
                <>
                    {activeTab === 'pages' && (
                        <div className="space-y-5">
                            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <Wrench className="w-4 h-4 text-red-500 stroke-[2.5px]" />
                                        <h3 className="text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)]">
                                            Mode Maintenance Global
                                        </h3>
                                    </div>
                                    <p className="text-xs text-[var(--text-secondary)] font-medium">
                                        Jika diaktifkan, seluruh halaman publik akan langsung terkunci dengan modal maintenance (halaman admin tetap bisa diakses).
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                    <span className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg border-2 ${
                                        settings.globalMaintenance
                                            ? 'bg-red-500/10 text-red-600 border-red-500/30'
                                            : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                    }`}>
                                        {settings.globalMaintenance ? 'Maintenance Aktif' : 'Normal'}
                                    </span>
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={settings.globalMaintenance}
                                        aria-label="Mode Maintenance Global"
                                        onClick={() => setSettings(prev => ({ ...prev, globalMaintenance: !prev.globalMaintenance }))}
                                        className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-[var(--mk-ink)] transition-colors cursor-pointer ${
                                            settings.globalMaintenance ? 'bg-red-600' : 'bg-gray-300 dark:bg-gray-700'
                                        }`}
                                    >
                                        <span
                                            className={`inline-block h-5 w-5 transform rounded-full bg-white border-2 border-[var(--mk-ink)] transition-transform ${
                                                settings.globalMaintenance ? 'translate-x-6' : 'translate-x-0.5'
                                            }`}
                                        />
                                    </button>
                                </div>
                            </div>

                            <div className="bg-[var(--card)] rounded-2xl border-2 border-[var(--border-strong)] overflow-hidden shadow-[4px_4px_0_var(--surface-2)]">
                                <div className="p-4 sm:p-5 border-b-2 border-[var(--border-strong)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)]">
                                            Kontrol Akses Per Halaman ({activePagesCount}/{PUBLIC_PAGES.length} Aktif)
                                        </h3>
                                        <p className="text-[11px] text-[var(--text-secondary)] font-medium mt-0.5">
                                            Nonaktifkan toggle untuk memunculkan modal maintenance yang tidak bisa ditutup pada halaman tersebut.
                                        </p>
                                    </div>
                                    <div className="flex gap-2 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => handleSetAllPages(true)}
                                            className="px-3 py-2 rounded-xl border-2 border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer font-display"
                                        >
                                            Aktifkan Semua
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleSetAllPages(false)}
                                            className="px-3 py-2 rounded-xl border-2 border-red-600 bg-red-500/10 text-red-700 dark:text-red-400 hover:bg-red-500 hover:text-white text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer font-display"
                                        >
                                            Tutup Semua
                                        </button>
                                    </div>
                                </div>

                                <div className="divide-y-2 divide-dashed divide-[var(--border-strong)]">
                                    {PUBLIC_PAGES.map(page => {
                                        const isActive = settings.pages[page.path] !== false
                                        return (
                                            <div
                                                key={page.path}
                                                className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-[var(--surface)] transition-colors"
                                            >
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="text-xs sm:text-sm font-black text-[var(--text-primary)] font-display uppercase tracking-wide">
                                                            {page.label}
                                                        </span>
                                                        <code className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--text-secondary)]">
                                                            {page.path}
                                                        </code>
                                                        <span
                                                            className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md border ${
                                                                isActive
                                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                                                    : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                                                            }`}
                                                        >
                                                            {isActive ? (
                                                                <>
                                                                    <CheckCircle2 className="w-3 h-3" /> Dapat Diakses
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <XCircle className="w-3 h-3" /> Maintenance
                                                                </>
                                                            )}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-[var(--text-secondary)] font-medium">
                                                        {page.description}
                                                    </p>
                                                </div>

                                                <ToggleSwitch
                                                    checked={isActive}
                                                    onChange={next => handleTogglePage(page.path, next)}
                                                    label={`Toggle akses halaman ${page.label}`}
                                                />
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'admin_pages' && (
                        <div className="bg-[var(--card)] rounded-2xl border-2 border-[var(--border-strong)] overflow-hidden shadow-[4px_4px_0_var(--surface-2)]">
                            <div className="p-4 sm:p-5 border-b-2 border-[var(--border-strong)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)]">
                                        Hak Akses Halaman Role Admin ({activeAdminPagesCount}/{ADMIN_DASHBOARD_PAGES.length} Diizinkan)
                                    </h3>
                                    <p className="text-[11px] text-[var(--text-secondary)] font-medium mt-0.5">
                                        Atur menu dan halaman dashboard mana saja yang boleh diakses oleh pengguna dengan role <strong>Admin</strong>.
                                    </p>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => handleSetAllAdminPages(true)}
                                        className="px-3 py-2 rounded-xl border-2 border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer font-display"
                                    >
                                        Izinkan Semua
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleSetAllAdminPages(false)}
                                        className="px-3 py-2 rounded-xl border-2 border-red-600 bg-red-500/10 text-red-700 dark:text-red-400 hover:bg-red-500 hover:text-white text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer font-display"
                                    >
                                        Batasi Semua
                                    </button>
                                </div>
                            </div>

                            <div className="divide-y-2 divide-dashed divide-[var(--border-strong)]">
                                {ADMIN_DASHBOARD_PAGES.map(page => {
                                    const isAllowed = settings.adminPages[page.path] !== false
                                    return (
                                        <div
                                            key={page.path}
                                            className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-[var(--surface)] transition-colors"
                                        >
                                            <div className="min-w-0 space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-xs sm:text-sm font-black text-[var(--text-primary)] font-display uppercase tracking-wide">
                                                        {page.label}
                                                    </span>
                                                    <code className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--text-secondary)]">
                                                        {page.path}
                                                    </code>
                                                    <span
                                                        className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md border ${
                                                            isAllowed
                                                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                                                : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                                                        }`}
                                                    >
                                                        {isAllowed ? (
                                                            <>
                                                                <CheckCircle2 className="w-3 h-3" /> Diizinkan
                                                            </>
                                                        ) : (
                                                            <>
                                                                <XCircle className="w-3 h-3" /> Dibatasi
                                                            </>
                                                        )}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-[var(--text-secondary)] font-medium">
                                                    {page.description}
                                                </p>
                                            </div>

                                            <ToggleSwitch
                                                checked={isAllowed}
                                                onChange={next => handleToggleAdminPage(page.path, next)}
                                                label={`Toggle akses admin ${page.label}`}
                                            />
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {activeTab === 'maintenance' && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] space-y-5">
                                <h3 className="text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)] border-b-2 border-dashed border-[var(--border-strong)] pb-3">
                                    Konten Modal Maintenance
                                </h3>

                                <div>
                                    <label className="block text-xs font-bold text-[var(--text-primary)] mb-2 font-display uppercase tracking-wide">
                                        Judul Modal
                                    </label>
                                    <input
                                        type="text"
                                        value={settings.maintenanceTitle}
                                        onChange={e => setSettings(prev => ({ ...prev, maintenanceTitle: e.target.value }))}
                                        placeholder="Halaman Sedang Maintenance"
                                        className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] text-xs sm:text-sm font-semibold"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[var(--text-primary)] mb-2 font-display uppercase tracking-wide">
                                        Pesan Keterangan
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={settings.maintenanceMessage}
                                        onChange={e => setSettings(prev => ({ ...prev, maintenanceMessage: e.target.value }))}
                                        placeholder="Halaman ini sedang dalam pemeliharaan..."
                                        className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] text-xs sm:text-sm font-medium"
                                    />
                                </div>

                                <div className="p-4 rounded-xl bg-[var(--surface)] border-2 border-[var(--border-strong)] space-y-4">
                                    <div className="flex items-center justify-between gap-4">
                                        <div>
                                            <span className="text-xs font-black text-[var(--text-primary)] font-display uppercase flex items-center gap-1.5">
                                                <Phone className="w-3.5 h-3.5 text-green-600" /> Tombol Hubungi Admin (WhatsApp)
                                            </span>
                                            <p className="text-[11px] text-[var(--text-secondary)] font-medium mt-0.5">
                                                Tampilkan tombol WhatsApp pada modal maintenance
                                            </p>
                                        </div>
                                        <ToggleSwitch
                                            checked={settings.showWhatsappSupport}
                                            onChange={next => setSettings(prev => ({ ...prev, showWhatsappSupport: next }))}
                                            label="Toggle tombol WhatsApp di modal maintenance"
                                        />
                                    </div>

                                    {settings.showWhatsappSupport && (
                                        <div>
                                            <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1.5 font-display uppercase tracking-wider">
                                                Nomor WhatsApp Admin (Format 62...)
                                            </label>
                                            <input
                                                type="text"
                                                value={settings.whatsappNumber}
                                                onChange={e => setSettings(prev => ({ ...prev, whatsappNumber: e.target.value }))}
                                                placeholder="6289601261250"
                                                className="w-full px-4 py-2.5 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] text-xs font-bold"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] flex flex-col">
                                <h3 className="text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)] border-b-2 border-dashed border-[var(--border-strong)] pb-3 mb-5 flex items-center gap-2">
                                    <Eye className="w-4 h-4 text-[var(--primary)]" /> Pratinjau Modal (Tidak Bisa Ditutup)
                                </h3>

                                <div className="flex-1 flex items-center justify-center bg-black/75 rounded-2xl p-6">
                                    <div className="bg-white text-[var(--mk-ink)] border-4 border-[var(--mk-ink)] rounded-3xl max-w-sm w-full p-6 shadow-[8px_8px_0_var(--mk-yellow)] text-center space-y-4 relative overflow-hidden">
                                        <div className="h-2 w-full bg-gradient-to-r from-[#C8102E] via-[#E07B1A] to-[#F5C400] absolute top-0 left-0" />
                                        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#C8102E]/10 border-2 border-[#C8102E] flex items-center justify-center text-[#C8102E]">
                                            <Wrench className="w-7 h-7 stroke-[2.5px]" />
                                        </div>
                                        <span className="inline-block px-3 py-1 rounded-full bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] text-[10px] font-black uppercase tracking-widest font-display">
                                            Mode Pemeliharaan
                                        </span>
                                        <h4 className="text-lg font-black uppercase tracking-tight font-display">
                                            {settings.maintenanceTitle || 'Halaman Sedang Maintenance'}
                                        </h4>
                                        <p className="text-xs text-[var(--mk-ink)]/80 font-medium leading-relaxed">
                                            {settings.maintenanceMessage || 'Halaman ini sedang dalam pemeliharaan sistem.'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'other' && (
                        <div className="space-y-5">
                            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <UserPlus className="w-4 h-4 text-[var(--primary)] stroke-[2.5px]" />
                                        <h3 className="text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)]">
                                            Status Pendaftaran DAD
                                        </h3>
                                    </div>
                                    <p className="text-xs text-[var(--text-secondary)] font-medium">
                                        Buka atau tutup formulir pendaftaran Darul Arqam Dasar (sinkron dengan menu Pendaftar DAD).
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                    <span className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg border-2 ${
                                        isDadOpen
                                            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                            : 'bg-red-500/10 text-red-600 border-red-500/30'
                                    }`}>
                                        {isDadOpen ? 'Dibuka' : 'Ditutup'}
                                    </span>
                                    <ToggleSwitch
                                        checked={isDadOpen}
                                        onChange={setIsDadOpen}
                                        label="Toggle status pendaftaran DAD"
                                    />
                                </div>
                            </div>

                            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <Megaphone className="w-4 h-4 text-amber-500 stroke-[2.5px]" />
                                            <h3 className="text-sm font-black uppercase tracking-wider font-display text-[var(--text-primary)]">
                                                Banner Pengumuman Publik
                                            </h3>
                                        </div>
                                        <p className="text-xs text-[var(--text-secondary)] font-medium">
                                            Tampilkan pita pengumuman penting di bagian paling atas halaman publik yang aktif.
                                        </p>
                                    </div>
                                    <ToggleSwitch
                                        checked={settings.announcementEnabled}
                                        onChange={next => setSettings(prev => ({ ...prev, announcementEnabled: next }))}
                                        label="Toggle banner pengumuman publik"
                                    />
                                </div>

                                {settings.announcementEnabled && (
                                    <div>
                                        <label className="block text-xs font-bold text-[var(--text-primary)] mb-2 font-display uppercase tracking-wide">
                                            Teks Pengumuman
                                        </label>
                                        <input
                                            type="text"
                                            value={settings.announcementText}
                                            onChange={e => setSettings(prev => ({ ...prev, announcementText: e.target.value }))}
                                            placeholder="Contoh: Pendaftaran DAD 2026 Gelombang 1 telah dibuka!"
                                            className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] text-xs sm:text-sm font-semibold"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}
