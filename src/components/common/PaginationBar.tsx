'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

type PaginationBarProps = {
    currentPage: number
    totalItems: number
    itemsPerPage?: number
    itemLabel?: string
    onPageChange: (page: number) => void
}

export default function PaginationBar({
    currentPage,
    totalItems,
    itemsPerPage = 10,
    itemLabel = 'data',
    onPageChange,
}: PaginationBarProps) {
    if (totalItems === 0) return null

    const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage))
    const safePage = Math.min(Math.max(1, currentPage), totalPages)
    const startIndex = (safePage - 1) * itemsPerPage

    return (
        <div className="p-4 sm:p-5 border-t-2 border-[var(--border-strong)] bg-[var(--surface)] flex flex-col sm:flex-row items-center justify-between gap-4 font-display">
            <p className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                Menampilkan{' '}
                <span className="text-[var(--text-primary)] font-black">
                    {startIndex + 1}–{Math.min(startIndex + itemsPerPage, totalItems)}
                </span>{' '}
                dari <span className="text-[var(--text-primary)] font-black">{totalItems}</span> {itemLabel}
            </p>

            <div className="flex items-center gap-1.5 flex-wrap justify-center">
                <button
                    type="button"
                    onClick={() => onPageChange(Math.max(1, safePage - 1))}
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
                                    onClick={() => onPageChange(page)}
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
                    onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
                    disabled={safePage === totalPages}
                    className="h-9 px-3 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--background)] text-[var(--text-primary)] hover:border-[var(--primary)] hover:text-[var(--primary)] text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="w-4 h-4 stroke-[2.5px]" />
                </button>
            </div>
        </div>
    )
}
