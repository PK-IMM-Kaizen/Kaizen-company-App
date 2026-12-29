'use client'

import { useState, useEffect, useMemo } from 'react'
import {
    Plus,
    Edit2,
    Trash2,
    ArrowLeft,
    AlertTriangle,
    Search,
    Calendar,
    Link as LinkIcon,
    Image as ImageIcon,
    RefreshCw,
    Upload,
    X,
    FileText,
    User,
    ChevronLeft,
    ChevronRight
} from 'lucide-react'
import { createBrowserClient } from '@supabase/ssr'
import { publicObjectPaths } from '../../../../lib/storageObjects'
import Swal from 'sweetalert2'

export interface AppNewsItem {
    id: number
    title: string
    slug: string
    excerpt: string
    content: string
    category: string
    date: string
    publishDate: string
    cover: string
    gallery: string[]
    status: 'draft' | 'published'
    pwmuUrl: string
    author: string
    newsType: 'pwmu' | 'internal'
}

const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 3000,
    timerProgressBar: true,
    didOpen: (toast) => {
        toast.onmouseenter = Swal.stopTimer
        toast.onmouseleave = Swal.resumeTimer
    }
})

export default function AdminBeritaPage() {
    const [role, setRole] = useState<string>('superadmin')
    const [news, setNews] = useState<AppNewsItem[]>([])
    const [isLoading, setIsLoading] = useState<boolean>(true)
    const [isSaving, setIsSaving] = useState<boolean>(false)
    const [view, setView] = useState<'list' | 'create' | 'edit'>('list')
    const [editItem, setEditItem] = useState<AppNewsItem | null>(null)
    const [search, setSearch] = useState('')
    const [currentPage, setCurrentPage] = useState<number>(1)
    const ITEMS_PER_PAGE = 10
    const [deleteId, setDeleteId] = useState<number | null>(null)

    const [coverFile, setCoverFile] = useState<File | null>(null)
    const [coverPreview, setCoverPreview] = useState<string>('')

    const [existingGallery, setExistingGallery] = useState<string[]>([])
    const [newGalleryFiles, setNewGalleryFiles] = useState<File[]>([])
    const [newGalleryPreviews, setNewGalleryPreviews] = useState<string[]>([])

    const supabase = useMemo(
        () =>
            createBrowserClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
            ),
        []
    )

    const [form, setForm] = useState({
        title: '',
        slug: '',
        excerpt: '',
        content: '',
        category: 'Informasi Publik',
        date: '',
        publishDate: '',
        cover: '',
        status: 'draft' as 'draft' | 'published',
        pwmuUrl: '',
        author: 'Masukkan Nama',
        newsType: 'internal' as 'pwmu' | 'internal'
    })

    useEffect(() => {
        const savedRole = localStorage.getItem('userRole')
        if (savedRole) setRole(savedRole)
        fetchNews()
    }, [supabase])

    const fetchNews = async () => {
        setIsLoading(true)
        try {
            const { data, error } = await supabase
                .from('news')
                .select('*')
                .order('id', { ascending: false })

            if (error) throw error

            if (data) {
                const formattedNews: AppNewsItem[] = data.map((item: any) => ({
                    id: item.id,
                    title: item.title || '',
                    slug: item.slug || '',
                    excerpt: item.excerpt || '',
                    content: item.content || '',
                    category: item.category || 'Bidang HPKP',
                    date: item.date || '',
                    publishDate: item.publish_date || '',
                    cover: item.cover || '',
                    gallery: Array.isArray(item.gallery) ? item.gallery : [],
                    status: item.status || 'draft',
                    pwmuUrl: item.pwmu_url || '',
                    author: item.author || '',
                    newsType: item.news_type || (item.pwmu_url ? 'pwmu' : 'internal')
                }))
                setNews(formattedNews)
            }
        } catch (error: any) {
            console.error('Gagal mengambil berita:', error.message)
            Toast.fire({
                icon: 'error',
                title: 'Gagal memuat data berita'
            })
        } finally {
            setIsLoading(false)
        }
    }

    const logActivity = async (action: string, target: string, type: string) => {
        try {
            const savedRole = localStorage.getItem('userRole')
            const adminName = savedRole === 'superadmin'
                ? 'Super Admin'
                : savedRole ? `Admin (${savedRole.toUpperCase()})` : 'Admin'

            const { error } = await supabase.from('system_logs').insert([
                {
                    admin_name: adminName,
                    action: action,
                    target: target,
                    type: type
                }
            ])

            if (error) throw error
        } catch (error: any) {
            console.error('Gagal merekam log berita ke Supabase:', error.message || error)
        }
    }

    const generateSlug = (text: string) => {
        return text
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)+/g, '')
    }

    const handleTitleChange = (titleVal: string) => {
        setForm(f => ({
            ...f,
            title: titleVal,
            slug: view === 'create' ? generateSlug(titleVal) : f.slug
        }))
    }

    const filtered = news.filter(n => n.title.toLowerCase().includes(search.toLowerCase()))

    useEffect(() => {
        setCurrentPage(1)
    }, [search])

    const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE))
    const safePage = Math.min(currentPage, totalPages)
    const startIndex = (safePage - 1) * ITEMS_PER_PAGE
    const paginatedNews = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE)

    const canPublish = role === 'superadmin' || role === 'bpi' || role === 'medkom'

    const resetMediaStates = () => {
        setCoverFile(null)
        setCoverPreview('')
        setExistingGallery([])
        setNewGalleryFiles([])
        setNewGalleryPreviews([])
    }

    const startCreate = () => {
        setForm({
            title: '',
            slug: '',
            excerpt: '',
            content: '',
            category: 'Bidang HPKP',
            date: '',
            publishDate: '',
            cover: '',
            status: 'draft',
            pwmuUrl: '',
            author: '',
            newsType: 'internal'
        })
        resetMediaStates()
        setEditItem(null)
        setView('create')
    }

    const startEdit = (item: AppNewsItem) => {
        setEditItem(item)
        setForm({
            title: item.title,
            slug: item.slug || generateSlug(item.title),
            excerpt: item.excerpt,
            content: item.content,
            category: item.category,
            date: item.date ?? '',
            publishDate: item.publishDate ?? '',
            cover: item.cover ?? '',
            status: item.status,
            pwmuUrl: item.pwmuUrl || '',
            author: item.author || '',
            newsType: item.newsType || (item.pwmuUrl ? 'pwmu' : 'internal')
        })
        setCoverFile(null)
        setCoverPreview(item.cover ?? '')
        setExistingGallery(item.gallery || [])
        setNewGalleryFiles([])
        setNewGalleryPreviews([])
        setView('edit')
    }

    const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (file) {
            setCoverFile(file)
            setCoverPreview(URL.createObjectURL(file))
        }
    }

    const handleGalleryFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || [])
        if (files.length > 0) {
            setNewGalleryFiles(prev => [...prev, ...files])
            const previews = files.map(file => URL.createObjectURL(file))
            setNewGalleryPreviews(prev => [...prev, ...previews])
        }
        e.target.value = ''
    }

    const removeExistingGalleryImage = (indexToRemove: number) => {
        setExistingGallery(prev => prev.filter((_, idx) => idx !== indexToRemove))
    }

    const removeNewGalleryImage = (indexToRemove: number) => {
        setNewGalleryFiles(prev => prev.filter((_, idx) => idx !== indexToRemove))
        setNewGalleryPreviews(prev => prev.filter((_, idx) => idx !== indexToRemove))
    }

    const uploadImageToSupabase = async (file: File, folder: string): Promise<string> => {
        const fileExt = file.name.split('.').pop()
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`
        const filePath = `${folder}/${fileName}`

        const { error: uploadError } = await supabase.storage
            .from('news_images')
            .upload(filePath, file)

        if (uploadError) throw uploadError

        const { data: { publicUrl } } = supabase.storage
            .from('news_images')
            .getPublicUrl(filePath)

        return publicUrl
    }

    // Halaman publik (Beranda, Berita, detail, sitemap) di-cache hingga 5 menit; minta server
    // menyegarkannya sekarang agar perubahan langsung tampil. Gagal di sini tidak membatalkan simpan.
    const refreshPublicNews = async () => {
        try {
            const res = await fetch('/api/revalidate/news', { method: 'POST' })
            if (!res.ok) console.warn('Revalidasi halaman berita gagal:', res.status)
        } catch (err) {
            console.warn('Revalidasi halaman berita gagal:', err)
        }
    }

    const handleSave = async () => {
        if (!form.title.trim()) {
            Toast.fire({
                icon: 'warning',
                title: 'Judul berita wajib diisi!'
            })
            return
        }

        setIsSaving(true)

        try {
            let finalCoverUrl = form.cover
            if (coverFile) {
                finalCoverUrl = await uploadImageToSupabase(coverFile, 'covers')
            }

            let uploadedGalleryUrls: string[] = []
            if (newGalleryFiles.length > 0) {
                uploadedGalleryUrls = await Promise.all(
                    newGalleryFiles.map(file => uploadImageToSupabase(file, 'galleries'))
                )
            }

            const finalGalleryArray = [...existingGallery, ...uploadedGalleryUrls]
            const finalSlug = form.slug.trim() || `${generateSlug(form.title)}-${Date.now().toString().slice(-4)}`

            const payload = {
                title: form.title,
                slug: finalSlug,
                excerpt: form.excerpt,
                content: form.content,
                category: form.category,
                date: form.date,
                publish_date: form.publishDate,
                cover: finalCoverUrl,
                gallery: finalGalleryArray,
                status: form.status,
                pwmu_url: form.newsType === 'pwmu' ? form.pwmuUrl : '',
                author: form.author || '',
                news_type: form.newsType,
                updated_at: new Date().toISOString()
            }

            if (view === 'create') {
                const { error } = await supabase.from('news').insert([payload])
                if (error) throw error

                await logActivity('menerbitkan berita', `Judul: "${form.title}"`, 'news')
                await refreshPublicNews()

                Toast.fire({
                    icon: 'success',
                    title: 'Berita berhasil ditambahkan!'
                })
            } else if (editItem) {
                const { error } = await supabase
                    .from('news')
                    .update(payload)
                    .eq('id', editItem.id)
                if (error) throw error

                await logActivity('memperbarui berita', `Judul: "${form.title}"`, 'news')
                await refreshPublicNews()

                Toast.fire({
                    icon: 'success',
                    title: 'Perubahan berhasil disimpan!'
                })
            }

            await fetchNews()
            resetMediaStates()
            setView('list')
        } catch (error: any) {
            console.error('Error saving news:', error)
            Toast.fire({
                icon: 'error',
                title: `Gagal menyimpan: ${error.message}`
            })
        } finally {
            setIsSaving(false)
        }
    }

    const handleDelete = async (id: number) => {
        try {
            const itemToDelete = news.find(n => n.id === id)
            const targetName = itemToDelete ? itemToDelete.title : 'Data Berita'

            const { error } = await supabase.from('news').delete().eq('id', id)
            if (error) throw error
            // File tidak dipakai baris lain (dicek 29 Des 2026); gagal hapus file tidak membatalkan hapus baris.
            const paths = publicObjectPaths('news_images', [itemToDelete?.cover, ...(itemToDelete?.gallery ?? [])])
            if (paths.length) {
                const { error: removeError } = await supabase.storage.from('news_images').remove(paths)
                if (removeError) console.warn('Gagal menghapus file:', removeError.message)
            }

            setNews(prev => prev.filter(n => n.id !== id))
            setDeleteId(null)

            await logActivity('menghapus berita', `Judul: "${targetName}"`, 'news')
            await refreshPublicNews()

            Toast.fire({
                icon: 'success',
                title: 'Berita berhasil dihapus!'
            })
        } catch (error: any) {
            Toast.fire({
                icon: 'error',
                title: `Gagal menghapus: ${error.message}`
            })
        }
    }

    if (view === 'create' || view === 'edit') {
        return (
            <div className="animate-in fade-in duration-300 space-y-5 sm:space-y-6 font-sans">
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setView('list')}
                        disabled={isSaving}
                        className="text-xs font-black text-[var(--text-primary)] uppercase tracking-widest hover:border-[var(--mk-ink)] hover:shadow-[2px_2px_0_var(--border)] flex items-center gap-2 font-display transition-all bg-[var(--surface)] px-4 py-2 rounded-xl border-2 border-[var(--border-strong)] cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4 text-[var(--primary)]" /> Kembali
                    </button>
                    <span className="text-[var(--border-strong)] font-black text-xl">/</span>
                    <h2 className="text-sm sm:text-base font-black text-[var(--text-primary)] font-display uppercase tracking-tight truncate">
                        {view === 'create' ? 'Input Berita Baru' : 'Edit Berita'}
                    </h2>
                </div>

                <div className="bg-[var(--card)] rounded-2xl p-5 sm:p-8 border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] flex flex-col relative overflow-hidden">
                    <div className="h-1 w-full bg-gradient-to-r from-[var(--primary)] via-[var(--accent)] to-[var(--accent-light)] absolute top-0 left-0" />

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 mt-2">
                        <div className="lg:col-span-2 space-y-5 sm:space-y-6">
                            <div className="p-4 bg-[var(--surface)] border-2 border-[var(--border-strong)] rounded-xl">
                                <label className="block text-[10px] font-black text-[var(--text-primary)] mb-3 font-display uppercase tracking-widest">
                                    Jenis Publikasi Berita
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setForm(f => ({ ...f, newsType: 'internal' }))}
                                        className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 cursor-pointer ${
                                            form.newsType === 'internal'
                                                ? 'bg-[var(--primary)] text-white border-[var(--mk-ink)] shadow-[3px_3px_0_var(--mk-ink)] -translate-y-0.5'
                                                : 'bg-[var(--background)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--mk-ink)]'
                                        }`}
                                    >
                                        <FileText className="w-5 h-5 shrink-0" />
                                        <div>
                                            <div className="text-xs font-black uppercase tracking-wider font-display">Berita Internal Kaizen</div>
                                            <div className={`text-[10px] mt-0.5 ${form.newsType === 'internal' ? 'text-white/80' : 'text-[var(--text-muted)]'}`}>
                                                Tulis artikel & upload foto langsung
                                            </div>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setForm(f => ({ ...f, newsType: 'pwmu' }))}
                                        className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 cursor-pointer ${
                                            form.newsType === 'pwmu'
                                                ? 'bg-blue-600 text-white border-[var(--mk-ink)] shadow-[3px_3px_0_var(--mk-ink)] -translate-y-0.5'
                                                : 'bg-[var(--background)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--mk-ink)]'
                                        }`}
                                    >
                                        <LinkIcon className="w-5 h-5 shrink-0" />
                                        <div>
                                            <div className="text-xs font-black uppercase tracking-wider font-display">Sinkronisasi PWMU.CO</div>
                                            <div className={`text-[10px] mt-0.5 ${form.newsType === 'pwmu' ? 'text-white/80' : 'text-[var(--text-muted)]'}`}>
                                                Tautkan berita eksternal dari PWMU
                                            </div>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            {form.newsType === 'pwmu' && (
                                <div className="p-4 sm:p-5 bg-blue-50/60 border-2 border-blue-300 shadow-[3px_3px_0_#bfdbfe] rounded-xl space-y-4">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-blue-700 font-display flex items-center gap-2.5">
                                        <div className="bg-blue-600 text-white p-1 rounded-md">
                                            <LinkIcon className="w-4 h-4 shrink-0" />
                                        </div>
                                        Tautan PWMU.CO
                                    </h3>
                                    <div>
                                        <label className="block text-[10px] font-black text-blue-900 mb-2 uppercase tracking-widest">
                                            URL Berita Asli PWMU
                                        </label>
                                        <input
                                            className="w-full px-4 py-3 rounded-xl border-2 border-blue-200 bg-white text-blue-900 focus:outline-none focus:border-blue-500 focus:shadow-[3px_3px_0_#93c5fd] transition-all text-xs sm:text-sm font-medium placeholder-blue-300"
                                            value={form.pwmuUrl}
                                            onChange={e => setForm(f => ({ ...f, pwmuUrl: e.target.value }))}
                                            placeholder="https://pwmu.co/..."
                                        />
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest">
                                    Judul Berita <span className="text-[var(--primary)]">*</span>
                                </label>
                                <input
                                    className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-bold placeholder-[var(--text-muted)]"
                                    value={form.title}
                                    onChange={e => handleTitleChange(e.target.value)}
                                    placeholder="Masukkan judul berita..."
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest">
                                        Slug URL (Otomatis)
                                    </label>
                                    <input
                                        className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--text-secondary)] focus:outline-none focus:border-[var(--primary)] transition-all text-xs font-mono font-bold"
                                        value={form.slug}
                                        onChange={e => setForm(f => ({ ...f, slug: generateSlug(e.target.value) }))}
                                        placeholder="judul-berita-otomatis"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest flex items-center gap-1.5">
                                        <User className="w-3.5 h-3.5 text-[var(--primary)]" /> Penulis / Redaksi
                                    </label>
                                    <input
                                        className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] transition-all text-xs sm:text-sm font-bold"
                                        value={form.author}
                                        onChange={e => setForm(f => ({ ...f, author: e.target.value }))}
                                        placeholder="Nama Penulis"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest">
                                    Ringkasan (Excerpt)
                                </label>
                                <textarea
                                    className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-medium placeholder-[var(--text-muted)] leading-relaxed"
                                    rows={3}
                                    value={form.excerpt}
                                    onChange={e => setForm(f => ({ ...f, excerpt: e.target.value }))}
                                    placeholder="Ringkasan singkat atau paragraf pembuka berita..."
                                    style={{ resize: 'vertical' }}
                                />
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest">
                                    Isi Berita Lengkap
                                </label>
                                <textarea
                                    className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-medium placeholder-[var(--text-muted)] leading-relaxed"
                                    rows={12}
                                    value={form.content}
                                    onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                                    placeholder="Tuliskan isi lengkap berita di sini..."
                                    style={{ resize: 'vertical' }}
                                />
                            </div>
                        </div>

                        <div className="space-y-5 sm:space-y-6">
                            <div className="p-4 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface)] space-y-3">
                                <label className="block text-[10px] font-black text-[var(--text-primary)] font-display uppercase tracking-widest flex items-center gap-1.5">
                                    <ImageIcon className="w-3.5 h-3.5 text-[var(--primary)]" /> Gambar Cover Utama
                                </label>

                                {coverPreview ? (
                                    <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden border-2 border-[var(--mk-ink)] shadow-[3px_3px_0_var(--mk-ink)] bg-white">
                                        <img src={coverPreview} alt="Cover Preview" className="w-full h-full object-cover" />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setCoverFile(null)
                                                setCoverPreview('')
                                                setForm(f => ({ ...f, cover: '' }))
                                            }}
                                            className="absolute top-2 right-2 p-1.5 bg-red-600 text-white rounded-lg border-2 border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)] hover:bg-red-700 cursor-pointer"
                                            title="Hapus Cover"
                                        >
                                            <X className="w-3.5 h-3.5 stroke-[3px]" />
                                        </button>
                                    </div>
                                ) : (
                                    <label className="flex flex-col items-center justify-center w-full aspect-[16/10] border-2 border-dashed border-[var(--border-strong)] rounded-xl bg-[var(--background)] hover:border-[var(--primary)] hover:bg-[var(--surface-2)] transition-all cursor-pointer p-4 text-center">
                                        <Upload className="w-6 h-6 text-[var(--primary)] mb-2" />
                                        <span className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider font-display">
                                            Pilih Foto Cover
                                        </span>
                                        <span className="text-[10px] text-[var(--text-muted)] mt-1">PNG, JPG, WEBP</span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleCoverChange}
                                            className="hidden"
                                        />
                                    </label>
                                )}

                                <div>
                                    <input
                                        type="text"
                                        className="w-full px-3 py-2 rounded-lg border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] text-[11px] font-medium placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
                                        value={form.cover}
                                        onChange={e => {
                                            setForm(f => ({ ...f, cover: e.target.value }))
                                            if (!coverFile) setCoverPreview(e.target.value)
                                        }}
                                        placeholder="Atau tempel URL gambar cover..."
                                    />
                                </div>
                            </div>

                            <div className="p-4 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface)] space-y-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-[10px] font-black text-[var(--text-primary)] font-display uppercase tracking-widest flex items-center gap-1.5">
                                        <ImageIcon className="w-3.5 h-3.5 text-[var(--primary)]" /> Galeri Foto ({existingGallery.length + newGalleryPreviews.length})
                                    </label>
                                    <label className="px-3 py-1.5 bg-[var(--accent-light)] text-[var(--mk-ink)] border-2 border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)] rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer hover:-translate-y-0.5 transition-all flex items-center gap-1 font-display">
                                        <Plus className="w-3 h-3 stroke-[3px]" /> Tambah Foto
                                        <input
                                            type="file"
                                            accept="image/*"
                                            multiple
                                            onChange={handleGalleryFilesChange}
                                            className="hidden"
                                        />
                                    </label>
                                </div>

                                {(existingGallery.length > 0 || newGalleryPreviews.length > 0) ? (
                                    <div className="grid grid-cols-3 gap-2.5 pt-1">
                                        {existingGallery.map((url, idx) => (
                                            <div key={`existing-${idx}`} className="relative aspect-square rounded-lg overflow-hidden border-2 border-[var(--border-strong)] bg-white group">
                                                <img src={url} alt={`Gallery ${idx}`} className="w-full h-full object-cover" />
                                                <button
                                                    type="button"
                                                    onClick={() => removeExistingGalleryImage(idx)}
                                                    className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-md border border-[var(--mk-ink)] opacity-90 hover:opacity-100 cursor-pointer"
                                                    title="Hapus Foto"
                                                >
                                                    <X className="w-3 h-3 stroke-[3px]" />
                                                </button>
                                            </div>
                                        ))}

                                        {newGalleryPreviews.map((previewUrl, idx) => (
                                            <div key={`new-${idx}`} className="relative aspect-square rounded-lg overflow-hidden border-2 border-[var(--primary)] bg-white">
                                                <img src={previewUrl} alt={`New Gallery ${idx}`} className="w-full h-full object-cover" />
                                                <span className="absolute bottom-1 left-1 bg-[var(--primary)] text-white text-[8px] font-black px-1.5 py-0.5 rounded uppercase">
                                                    Baru
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => removeNewGalleryImage(idx)}
                                                    className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-md border border-[var(--mk-ink)] cursor-pointer"
                                                    title="Batal Upload Foto"
                                                >
                                                    <X className="w-3 h-3 stroke-[3px]" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-[var(--text-muted)] font-medium py-3 text-center border border-dashed border-[var(--border-strong)] rounded-lg bg-[var(--background)]">
                                        Belum ada foto dokumentasi tambahan. Klik <strong>+ Tambah Foto</strong> (bisa pilih banyak sekaligus).
                                    </p>
                                )}
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest">
                                    Kategori
                                </label>
                                <select
                                    className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-bold cursor-pointer outline-none"
                                    value={form.category}
                                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                                >
                                    {['Bidang HPKP', 'Bidang Kader', 'Organisasi', 'Medkom', 'Kewirausahaan', 'Bidang RPK'].map(c => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" /> Tanggal Kegiatan
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-medium placeholder-[var(--text-muted)]"
                                        value={form.date}
                                        onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                                        placeholder="Misal: 22 November 2026"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" /> Tanggal Rilis
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-medium placeholder-[var(--text-muted)]"
                                        value={form.publishDate}
                                        onChange={e => setForm(f => ({ ...f, publishDate: e.target.value }))}
                                        placeholder="Misal: 23 November 2026"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-[var(--text-primary)] mb-2 font-display uppercase tracking-widest">
                                    Status Terbit
                                </label>
                                <select
                                    className="w-full px-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none"
                                    value={form.status}
                                    onChange={e => setForm(f => ({ ...f, status: e.target.value as 'draft' | 'published' }))}
                                    disabled={!canPublish}
                                >
                                    <option value="draft">Draft (Simpan Sementara)</option>
                                    {canPublish && <option value="published">Terbit (Publish ke Web)</option>}
                                </select>
                            </div>

                            <div className="pt-6 space-y-3 border-t-2 border-dashed border-[var(--border-strong)]">
                                <button
                                    onClick={handleSave}
                                    disabled={isSaving}
                                    className="w-full py-3.5 px-4 bg-[var(--primary)] text-white text-xs font-black tracking-widest uppercase rounded-xl border-2 border-transparent hover:border-[var(--mk-ink)] shadow-[3px_3px_0_rgba(200,16,46,0.2)] hover:shadow-[3px_3px_0_var(--mk-ink)] transition-all flex justify-center items-center gap-2 cursor-pointer font-display hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                                >
                                    {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                                    {isSaving ? 'Mengunggah & Menyimpan...' : (view === 'create' ? 'Simpan Berita' : 'Simpan Perubahan')}
                                </button>
                                <button
                                    onClick={() => setView('list')}
                                    disabled={isSaving}
                                    className="w-full py-3.5 px-4 bg-[var(--surface)] text-[var(--text-primary)] text-xs font-black tracking-widest uppercase rounded-xl border-2 border-[var(--border-strong)] hover:border-[var(--mk-ink)] hover:shadow-[3px_3px_0_var(--mk-ink)] transition-all cursor-pointer font-display hover:-translate-y-0.5"
                                >
                                    Batal
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="space-y-6 font-sans">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--card)] p-5 sm:p-6 rounded-2xl border-2 border-[var(--border-strong)] shadow-[4px_4px_0_var(--surface-2)] relative overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-[var(--primary)] via-[var(--accent)] to-[var(--accent-light)] absolute top-0 left-0" />
                <div>
                    <h2 className="text-lg sm:text-xl font-black text-[var(--text-primary)] font-display flex items-center gap-3">
                        Kelola Berita
                        <span className="bg-[var(--primary)] text-white text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider border-2 border-[var(--primary-dark)] shadow-[2px_2px_0_rgba(200,16,46,0.3)]">
                            {news.length} Total
                        </span>
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1.5 font-medium">
                        Kelola berita internal Kaizen & sinkronisasi PWMU.CO
                    </p>
                </div>
                <div className="flex gap-3 w-full sm:w-auto">
                    <button
                        onClick={fetchNews}
                        className="p-3 bg-[var(--surface)] border-2 border-[var(--border-strong)] text-[var(--text-primary)] hover:text-[var(--primary)] hover:border-[var(--primary)] hover:shadow-[3px_3px_0_rgba(200,16,46,0.15)] rounded-xl transition-all cursor-pointer hover:-translate-y-0.5"
                        title="Segarkan Data"
                    >
                        <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                        onClick={startCreate}
                        className="flex-1 sm:flex-none py-3 px-5 sm:px-6 bg-[var(--primary)] text-white text-xs font-black tracking-widest uppercase rounded-xl border-2 border-transparent hover:border-[var(--mk-ink)] shadow-[3px_3px_0_rgba(200,16,46,0.2)] hover:shadow-[3px_3px_0_var(--mk-ink)] transition-all flex items-center justify-center gap-2 cursor-pointer font-display hover:-translate-y-0.5"
                    >
                        <Plus className="w-4 h-4 stroke-[3px]" /> Input Berita
                    </button>
                </div>
            </div>

            {deleteId !== null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
                    <div className="bg-[var(--card)] rounded-2xl p-6 sm:p-8 max-w-sm w-full border-2 border-[var(--border-strong)] shadow-[8px_8px_0_var(--mk-ink)] animate-in fade-in zoom-in-95 duration-200">
                        <div className="w-12 h-12 rounded-xl bg-red-100 border-2 border-red-500 flex items-center justify-center mb-5 shadow-[3px_3px_0_#ef4444]">
                            <AlertTriangle className="w-6 h-6 text-red-600" />
                        </div>
                        <h3 className="font-black text-xl font-display text-[var(--text-primary)] mb-2 uppercase tracking-wide">Hapus Berita?</h3>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium leading-relaxed mb-6">
                            Berita ini akan dihapus dari sistem website Kaizen secara permanen. Tindakan ini tidak dapat dibatalkan.
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setDeleteId(null)}
                                className="flex-1 py-3 bg-[var(--surface-2)] border-2 border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-black tracking-widest uppercase rounded-xl hover:border-[var(--mk-ink)] hover:shadow-[3px_3px_0_var(--mk-ink)] transition-all cursor-pointer font-display hover:-translate-y-0.5"
                            >
                                Batal
                            </button>
                            <button
                                onClick={() => handleDelete(deleteId)}
                                className="flex-1 py-3 bg-red-600 text-white text-xs font-black tracking-widest uppercase rounded-xl border-2 border-red-700 hover:border-black hover:shadow-[3px_3px_0_#000] transition-all cursor-pointer font-display hover:-translate-y-0.5"
                            >
                                Hapus
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="bg-[var(--card)] rounded-2xl border-2 border-[var(--border-strong)] overflow-hidden shadow-[4px_4px_0_var(--surface-2)]">
                <div className="p-4 sm:p-5 border-b-2 border-[var(--border-strong)] flex items-center bg-[var(--surface)]">
                    <div className="relative w-full sm:w-80 group">
                        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2 group-focus-within:text-[var(--primary)] transition-colors" />
                        <input
                            type="text"
                            placeholder="Cari judul berita..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="w-full pl-11 pr-4 py-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] font-bold placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus:shadow-[3px_3px_0_rgba(200,16,46,0.15)] transition-all text-xs sm:text-sm"
                        />
                    </div>
                </div>

                <div className="overflow-x-auto w-full scrollbar-none">
                    {isLoading ? (
                        <div className="text-center py-16 text-[var(--text-muted)] font-display text-sm font-black flex items-center justify-center gap-3 uppercase tracking-widest">
                            <RefreshCw className="w-5 h-5 animate-spin text-[var(--primary)]" />
                            Memuat Data...
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="text-center py-16">
                            <p className="text-sm text-[var(--text-muted)] font-black uppercase tracking-widest">Tidak ada berita yang ditemukan.</p>
                        </div>
                    ) : (
                        <table className="w-full text-left border-collapse min-w-[720px]">
                            <thead>
                            <tr className="bg-[var(--surface)] border-b-2 border-[var(--border-strong)] text-[10px] sm:text-xs text-[var(--text-primary)] uppercase tracking-widest font-display">
                                <th className="p-4 sm:p-5 font-black pl-5 sm:pl-6 min-w-[260px]">Detail Berita</th>
                                <th className="p-4 sm:p-5 font-black">Sumber</th>
                                <th className="p-4 sm:p-5 font-black">Kategori</th>
                                <th className="p-4 sm:p-5 font-black hidden md:table-cell">Tanggal Rilis</th>
                                <th className="p-4 sm:p-5 font-black">Status</th>
                                <th className="p-4 sm:p-5 font-black text-right pr-5 sm:pr-6">Aksi</th>
                            </tr>
                            </thead>
                            <tbody>
                            {paginatedNews.map(n => (
                                <tr key={n.id} className="border-b-2 border-[var(--border-strong)] last:border-b-0 hover:bg-[var(--surface-2)] transition-colors group">
                                    <td className="p-4 sm:p-5 pl-5 sm:pl-6">
                                        <div className="flex gap-4 items-start">
                                            <div className="w-16 h-12 sm:w-20 sm:h-14 rounded-xl bg-[var(--background)] overflow-hidden shrink-0 border-2 border-[var(--border-strong)] shadow-[2px_2px_0_var(--border-strong)] flex items-center justify-center">
                                                {n.cover ? (
                                                    <img src={n.cover} alt={n.title} className="w-full h-full object-cover" />
                                                ) : (
                                                    <ImageIcon className="w-5 h-5 text-[var(--text-muted)]" />
                                                )}
                                            </div>
                                            <div className="min-w-0 pt-0.5">
                                                <span className="font-black text-xs sm:text-sm line-clamp-2 text-[var(--text-primary)] font-display">
                                                    {n.title}
                                                </span>
                                                <p className="text-[10px] mt-1.5 text-[var(--text-secondary)] font-bold flex items-center gap-2 uppercase tracking-wide">
                                                    <span>Oleh: {n.author}</span>
                                                    {n.gallery && n.gallery.length > 0 && (
                                                        <span className="bg-[var(--surface-2)] px-1.5 py-0.5 rounded border border-[var(--border-strong)]">
                                                            +{n.gallery.length} Foto
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-4 sm:p-5 whitespace-nowrap">
                                        <span className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border-2 ${
                                            n.newsType === 'pwmu'
                                                ? 'bg-blue-50 text-blue-700 border-blue-400'
                                                : 'bg-[var(--accent-light)] text-[var(--mk-ink)] border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)]'
                                        }`}>
                                            {n.newsType === 'pwmu' ? 'PWMU.CO' : 'Kaizen'}
                                        </span>
                                    </td>
                                    <td className="p-4 sm:p-5">
                                        <span className="text-[9px] sm:text-[10px] font-black text-[var(--primary)] font-display uppercase tracking-widest bg-[var(--primary)]/10 px-3 py-1.5 rounded-lg border-2 border-[var(--primary)] shadow-[2px_2px_0_rgba(200,16,46,0.2)] whitespace-nowrap">
                                            {n.category}
                                        </span>
                                    </td>
                                    <td className="p-4 sm:p-5 text-xs text-[var(--text-secondary)] font-bold hidden md:table-cell whitespace-nowrap">
                                        {n.publishDate || '-'}
                                    </td>
                                    <td className="p-4 sm:p-5 whitespace-nowrap">
                                        <span className={`px-3 py-1.5 rounded-lg text-[9px] sm:text-[10px] font-black uppercase tracking-widest border-2 shadow-[2px_2px_0_currentColor] ${
                                            n.status === 'published' ? 'bg-green-50 text-green-700 border-green-600'
                                                : 'bg-orange-50 text-orange-700 border-orange-500'
                                        }`}>
                                            {n.status === 'published' ? 'Terbit' : 'Draft'}
                                        </span>
                                    </td>
                                    <td className="p-4 sm:p-5 pr-5 sm:pr-6 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <button
                                                onClick={() => startEdit(n)}
                                                className="p-2 sm:p-2.5 bg-white border-2 border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-blue-600 hover:border-blue-600 hover:shadow-[2px_2px_0_#2563eb] rounded-xl transition-all cursor-pointer hover:-translate-y-0.5"
                                                title="Edit Data"
                                            >
                                                <Edit2 className="w-4 h-4 stroke-[3px]" />
                                            </button>
                                            <button
                                                onClick={() => setDeleteId(n.id)}
                                                className="p-2 sm:p-2.5 bg-white border-2 border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-red-600 hover:border-red-600 hover:shadow-[2px_2px_0_#dc2626] rounded-xl transition-all cursor-pointer hover:-translate-y-0.5"
                                                title="Hapus Data"
                                            >
                                                <Trash2 className="w-4 h-4 stroke-[3px]" />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            </tbody>
                        </table>
                    )}
                </div>

                {!isLoading && filtered.length > 0 && (
                    <div className="p-4 sm:p-5 border-t-2 border-[var(--border-strong)] bg-[var(--surface)] flex flex-col sm:flex-row items-center justify-between gap-4 font-display">
                        <p className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                            Menampilkan <span className="text-[var(--text-primary)] font-black">{startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, filtered.length)}</span> dari <span className="text-[var(--text-primary)] font-black">{filtered.length}</span> berita
                        </p>

                        <div className="flex items-center gap-1.5 flex-wrap justify-center">
                            <button
                                type="button"
                                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                disabled={safePage === 1}
                                className="h-9 px-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] hover:border-[var(--primary)] hover:text-[var(--primary)] text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <ChevronLeft className="w-4 h-4 stroke-[2.5px]" />
                                <span className="hidden sm:inline">Prev</span>
                            </button>

                            {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                                .filter(page => page === 1 || page === totalPages || Math.abs(page - safePage) <= 1)
                                .map((page, idx, arr) => {
                                    const prevPage = arr[idx - 1]
                                    const showEllipsis = prevPage !== undefined && page - prevPage > 1
                                    return (
                                        <span key={page} className="flex items-center gap-1.5">
                                            {showEllipsis && (
                                                <span className="px-1.5 text-xs font-black text-[var(--text-muted)]">...</span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setCurrentPage(page)}
                                                className={`h-9 min-w-[36px] px-2.5 rounded-xl border-2 text-xs font-black transition-all cursor-pointer ${
                                                    page === safePage
                                                        ? 'bg-[var(--primary)] text-white border-[var(--mk-ink)] shadow-[2px_2px_0_var(--mk-ink)]'
                                                        : 'bg-[var(--background)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--primary)] hover:text-[var(--primary)]'
                                                }`}
                                            >
                                                {page}
                                            </button>
                                        </span>
                                    )
                                })}

                            <button
                                type="button"
                                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                disabled={safePage === totalPages}
                                className="h-9 px-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] hover:border-[var(--primary)] hover:text-[var(--primary)] text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <span className="hidden sm:inline">Next</span>
                                <ChevronRight className="w-4 h-4 stroke-[2.5px]" />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}