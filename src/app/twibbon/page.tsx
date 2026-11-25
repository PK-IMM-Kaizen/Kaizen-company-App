'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import {
    Upload,
    Download,
    Image as ImageIcon,
    ZoomIn,
    ZoomOut,
    RotateCcw,
    Move,
    LayoutTemplate,
    Loader2,
    Copy,
    Check,
    MessageSquareQuote,
    Sparkles,
    BookOpen,
    CheckCircle2
} from 'lucide-react'

export default function TwibbonGenerator() {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const videoRef = useRef<HTMLVideoElement>(null)
    const offscreenRef = useRef<HTMLCanvasElement | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const animationRef = useRef<number>(0)

    const [userImg, setUserImg] = useState<HTMLImageElement | null>(null)
    const [baseScale, setBaseScale] = useState<number>(1)
    const [scale, setScale] = useState<number>(1)
    const [position, setPosition] = useState({ x: 0, y: 0 })
    const [isDragging, setIsDragging] = useState(false)
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
    const [isRecording, setIsRecording] = useState<boolean>(false)
    const [recordProgress, setRecordProgress] = useState<number>(0)

    const [nama, setNama] = useState<string>('')
    const [prodi, setProdi] = useState<string>('')
    const [quotes, setQuotes] = useState<string>('')
    const [isCaptionGenerated, setIsCaptionGenerated] = useState<boolean>(false)
    const [isCopied, setIsCopied] = useState<boolean>(false)

    const CANVAS_WIDTH = 1080
    const CANVAS_HEIGHT = 1350

    const isFormValid = nama.trim() !== '' && prodi.trim() !== '' && quotes.trim() !== ''

    const handleInputChange =
        (setter: React.Dispatch<React.SetStateAction<string>>) =>
            (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                setter(e.target.value)
                if (isCaptionGenerated) setIsCaptionGenerated(false)
            }

    const generatedCaption = `Assalamualaikum Warahmatullahi Wabarakatuh

"${quotes.trim()}"

Saya ${nama.trim()} dari ${prodi.trim()} Fakultas Teknik Universitas Muhammadiyah Surabaya siap mengikuti kegiatan DAD PK IMM KAIZEN 2026 @imm_kaizen

#immkaizen #1bytelebihdekat #kaderautentik #DADKaizen2026`

    const handleCopyCaption = async () => {
        try {
            await navigator.clipboard.writeText(generatedCaption)
            setIsCopied(true)
            setTimeout(() => setIsCopied(false), 2500)
        } catch {
            const textArea = document.createElement('textarea')
            textArea.value = generatedCaption
            document.body.appendChild(textArea)
            textArea.select()
            document.execCommand('copy')
            document.body.removeChild(textArea)
            setIsCopied(true)
            setTimeout(() => setIsCopied(false), 2500)
        }
    }

    useEffect(() => {
        offscreenRef.current = document.createElement('canvas')
        offscreenRef.current.width = CANVAS_WIDTH
        offscreenRef.current.height = CANVAS_HEIGHT
    }, [])

    useEffect(() => {
        if (videoRef.current && userImg) {
            videoRef.current.play().catch(() => {})
        }
    }, [userImg])

    const renderFrame = useCallback(() => {
        const canvas = canvasRef.current
        const video = videoRef.current
        const offscreen = offscreenRef.current

        if (!canvas || !video || !offscreen) return

        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        const offCtx = offscreen.getContext('2d', { willReadFrequently: true })
        if (!ctx || !offCtx) return

        if (video.readyState >= 2) {
            canvas.width = CANVAS_WIDTH
            canvas.height = CANVAS_HEIGHT

            if (isRecording && video.duration > 0) {
                const progress = Math.min(100, Math.round((video.currentTime / video.duration) * 100))
                setRecordProgress(progress)
            }

            ctx.clearRect(0, 0, canvas.width, canvas.height)
            if (userImg) {
                const scaledWidth = userImg.width * scale
                const scaledHeight = userImg.height * scale
                ctx.drawImage(userImg, position.x, position.y, scaledWidth, scaledHeight)
            } else {
                ctx.fillStyle = '#e5e7eb'
                ctx.fillRect(0, 0, canvas.width, canvas.height)
            }

            try {
                offCtx.drawImage(video, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
                const frameData = offCtx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
                const data = frameData.data

                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i]
                    const g = data[i + 1]
                    const b = data[i + 2]

                    if (r > 180 && g < 120 && b > 180) {
                        data[i + 3] = 0
                    }
                }
                offCtx.putImageData(frameData, 0, 0)

                ctx.drawImage(offscreen, 0, 0)
            } catch {
            }
        }

        animationRef.current = requestAnimationFrame(renderFrame)
    }, [userImg, scale, position, isRecording])

    useEffect(() => {
        animationRef.current = requestAnimationFrame(renderFrame)
        return () => {
            if (animationRef.current) cancelAnimationFrame(animationRef.current)
        }
    }, [renderFrame])

    const resetTransform = (img: HTMLImageElement) => {
        const initialScale = Math.max(CANVAS_WIDTH / img.width, CANVAS_HEIGHT / img.height)
        setBaseScale(initialScale)
        setScale(initialScale)
        setPosition({
            x: (CANVAS_WIDTH - img.width * initialScale) / 2,
            y: (CANVAS_HEIGHT - img.height * initialScale) / 2
        })
    }

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        const reader = new FileReader()
        reader.onload = (event) => {
            const img = new window.Image()
            img.src = event.target?.result as string
            img.onload = () => {
                setUserImg(img)
                resetTransform(img)
            }
        }
        reader.readAsDataURL(file)
    }

    const adjustZoom = (delta: number) => {
        if (!userImg || isRecording) return
        setScale((prev) => {
            const minZoom = baseScale * 0.4
            const maxZoom = baseScale * 3.5
            return Math.min(maxZoom, Math.max(minZoom, +(prev + delta).toFixed(3)))
        })
    }

    const getCoordinates = (e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
        const canvas = canvasRef.current
        if (!canvas) return { x: 0, y: 0 }
        const rect = canvas.getBoundingClientRect()
        const scaleX = canvas.width / rect.width
        const scaleY = canvas.height / rect.height

        if ('touches' in e) {
            return {
                x: (e.touches[0].clientX - rect.left) * scaleX,
                y: (e.touches[0].clientY - rect.top) * scaleY
            }
        }
        return {
            x: ((e as React.MouseEvent).clientX - rect.left) * scaleX,
            y: ((e as React.MouseEvent).clientY - rect.top) * scaleY
        }
    }

    const onPointerDown = (e: React.MouseEvent | React.TouchEvent) => {
        if (!userImg || isRecording) return
        setIsDragging(true)
        const { x, y } = getCoordinates(e)
        setDragStart({ x: x - position.x, y: y - position.y })
    }

    const onPointerMove = (e: React.MouseEvent | React.TouchEvent) => {
        if (!isDragging || !userImg || isRecording) return
        e.preventDefault()
        const { x, y } = getCoordinates(e)
        setPosition({ x: x - dragStart.x, y: y - dragStart.y })
    }

    const onPointerUp = () => setIsDragging(false)

    const downloadTwibbonVideo = () => {
        const canvas = canvasRef.current
        const video = videoRef.current
        if (!canvas || !video) return

        setIsRecording(true)
        setRecordProgress(0)

        let mimeType = 'video/webm'
        if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')) {
            mimeType = 'video/mp4'
        }

        const stream = canvas.captureStream(30)
        const recorder = new MediaRecorder(stream, { mimeType })
        const chunks: BlobPart[] = []

        recorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data)
        }

        recorder.onstop = () => {
            const blob = new Blob(chunks, { type: mimeType })
            const url = URL.createObjectURL(blob)

            const link = document.createElement('a')
            const ext = mimeType.includes('mp4') ? 'mp4' : 'webm'
            link.download = `Twibbon-DAD-IMM-${Date.now()}.${ext}`
            link.href = url
            link.click()

            URL.revokeObjectURL(url)
            setIsRecording(false)
            setRecordProgress(0)
        }

        const wasLooping = video.loop
        video.loop = false
        video.currentTime = 0
        video.play()

        recorder.start()

        video.onended = () => {
            recorder.stop()
            video.loop = wasLooping
            if (wasLooping) video.play()
            video.onended = null
        }
    }

    const zoomPercentage = baseScale > 0 ? Math.round((scale / baseScale) * 100) : 100

    return (
        <div className="w-full mk-bg-light min-h-screen font-sans selection:bg-[var(--mk-yellow)] selection:text-[var(--mk-ink)] relative overflow-x-hidden">
            <video
                ref={videoRef}
                src="/twibbon/twibbon_magenta.mp4"
                autoPlay
                loop
                muted
                playsInline
                className="hidden"
            />

            <div className="bg-[var(--mk-maroon-deep)] pt-24 sm:pt-32 lg:pt-36 pb-28 sm:pb-36 lg:pb-40 relative z-0 border-b-4 border-[var(--mk-yellow)] overflow-hidden">
                <div
                    className="absolute inset-0 opacity-20 pointer-events-none"
                    style={{
                        backgroundImage: 'radial-gradient(circle, var(--mk-yellow) 1.5px, transparent 1.5px)',
                        backgroundSize: '24px 24px'
                    }}
                ></div>
                <div className="hidden sm:block absolute -left-10 top-24 w-32 h-32 rounded-full border-4 border-[var(--mk-yellow)]/20 pointer-events-none"></div>
                <div className="hidden sm:block absolute -right-12 bottom-16 w-40 h-40 rotate-12 border-4 border-[var(--mk-orange)]/25 rounded-3xl pointer-events-none"></div>

                <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
                    <div className="inline-flex items-center justify-center gap-2 mb-5 sm:mb-6 bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[var(--mk-ink)] font-black uppercase tracking-widest text-[11px] sm:text-sm font-display">
                         Generate Twibbon
                    </div>
                    <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black text-white leading-tight tracking-tight font-display drop-shadow-[4px_4px_0_var(--mk-ink)] max-w-4xl mx-auto mb-3 sm:mb-4 uppercase">
                        Twibbon DAD 2026
                    </h1>
                    <p className="text-white/85 font-medium text-xs sm:text-base max-w-2xl mx-auto leading-relaxed px-2">
                        Darul Arqom Dasar Pimpinan Komisariat IMM Kaizen 2026. Unggah foto terbaikmu, atur posisinya, dan bagikan semangat otentik ke media sosial!
                    </p>
                </div>
            </div>

            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-16 sm:-mt-20 lg:-mt-24 relative z-10 mb-20 sm:mb-24 space-y-6 sm:space-y-8">

                <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] sm:shadow-[8px_8px_0_var(--mk-ink)] relative overflow-hidden">
                    <div
                        className="absolute inset-0 opacity-[0.03] pointer-events-none"
                        style={{
                            backgroundImage: 'radial-gradient(circle, var(--mk-ink) 1.5px, transparent 1.5px)',
                            backgroundSize: '16px 16px'
                        }}
                    ></div>

                    <div className="relative z-10 flex items-center gap-2.5 mb-4 pb-3 border-b-2 border-dashed border-[var(--mk-ink)]/20">
                        <div className="w-8 h-8 rounded-lg bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] flex items-center justify-center shrink-0">
                            <BookOpen className="w-4 h-4 text-[var(--mk-ink)] stroke-[2.5px]" />
                        </div>
                        <div>
                            <h2 className="font-black text-sm sm:text-base uppercase tracking-wider text-[var(--mk-ink)] font-display">
                                Panduan Cara Membuat Twibbon
                            </h2>
                            <p className="text-[11px] sm:text-xs text-[var(--mk-ink)]/65 font-medium">
                                Ikuti 4 langkah mudah berikut untuk membuat twibbon video & caption-mu
                            </p>
                        </div>
                    </div>

                    <div className="relative z-10 grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        <div className="bg-[var(--mk-light)] p-3.5 sm:p-4 rounded-xl border-2 border-[var(--mk-ink)] flex items-start gap-3">
                            <span className="w-6 h-6 rounded-full bg-[var(--mk-maroon)] text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5 font-display">
                                1
                            </span>
                            <div>
                                <h3 className="font-black text-xs sm:text-sm uppercase text-[var(--mk-ink)] font-display">
                                    Unggah Foto
                                </h3>
                                <p className="text-[11px] sm:text-xs text-[var(--mk-ink)]/75 mt-1 leading-snug">
                                    Pilih foto terbaikmu dari galeri HP atau komputer.
                                </p>
                            </div>
                        </div>

                        <div className="bg-[var(--mk-light)] p-3.5 sm:p-4 rounded-xl border-2 border-[var(--mk-ink)] flex items-start gap-3">
                            <span className="w-6 h-6 rounded-full bg-[var(--mk-orange)] text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5 font-display">
                                2
                            </span>
                            <div>
                                <h3 className="font-black text-xs sm:text-sm uppercase text-[var(--mk-ink)] font-display">
                                    Atur Posisi
                                </h3>
                                <p className="text-[11px] sm:text-xs text-[var(--mk-ink)]/75 mt-1 leading-snug">
                                    Geser & atur zoom foto agar pas di lingkaran bingkai.
                                </p>
                            </div>
                        </div>

                        <div className="bg-[var(--mk-light)] p-3.5 sm:p-4 rounded-xl border-2 border-[var(--mk-ink)] flex items-start gap-3">
                            <span className="w-6 h-6 rounded-full bg-[var(--mk-yellow)] text-[var(--mk-ink)] border border-[var(--mk-ink)] font-black text-xs flex items-center justify-center shrink-0 mt-0.5 font-display">
                                3
                            </span>
                            <div>
                                <h3 className="font-black text-xs sm:text-sm uppercase text-[var(--mk-ink)] font-display">
                                    Unduh Video
                                </h3>
                                <p className="text-[11px] sm:text-xs text-[var(--mk-ink)]/75 mt-1 leading-snug">
                                    Klik download dan tunggu proses perekaman selesai (±25 dtk).
                                </p>
                            </div>
                        </div>

                        <div className="bg-[var(--mk-light)] p-3.5 sm:p-4 rounded-xl border-2 border-[var(--mk-ink)] flex items-start gap-3">
                            <span className="w-6 h-6 rounded-full bg-[var(--mk-ink)] text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5 font-display">
                                4
                            </span>
                            <div>
                                <h3 className="font-black text-xs sm:text-sm uppercase text-[var(--mk-ink)] font-display">
                                    Buat Caption
                                </h3>
                                <p className="text-[11px] sm:text-xs text-[var(--mk-ink)]/75 mt-1 leading-snug">
                                    Isi biodata & motivasi, lalu salin caption siap posting.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-8 items-start">
                    <div className="md:col-span-6 lg:col-span-7 md:sticky md:top-24 bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] sm:shadow-[8px_8px_0_var(--mk-ink)] relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-24 h-24 bg-[var(--mk-yellow)] border-l-4 border-b-4 border-[var(--mk-ink)] rounded-bl-[40px] pointer-events-none opacity-25 transform translate-x-4 -translate-y-4"></div>
                        <div className="absolute bottom-6 left-6 w-16 h-16 bg-[var(--mk-maroon)] border-4 border-[var(--mk-ink)] rounded-full pointer-events-none opacity-10"></div>
                        <div className="absolute top-1/2 -right-4 w-12 h-32 bg-[var(--mk-orange)] border-4 border-[var(--mk-ink)] rounded-full pointer-events-none opacity-10"></div>

                        <div className="relative z-10 flex items-center justify-between gap-2 mb-3 sm:mb-4 border-b-2 border-dashed border-[var(--mk-ink)]/20 pb-3">
                            <div className="flex items-center gap-2 text-[var(--mk-ink)] font-black uppercase tracking-wider font-display text-xs sm:text-sm">
                                <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--mk-orange)] shrink-0" />
                                <span>Preview Twibbon (4:5)</span>
                            </div>
                            {isRecording ? (
                                <span className="flex items-center gap-1.5 bg-red-100 text-red-600 px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-black tracking-widest uppercase animate-pulse border border-red-300 shrink-0">
                                    <span className="w-2 h-2 rounded-full bg-red-600"></span> {recordProgress}%
                                </span>
                            ) : (
                                userImg && (
                                    <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-bold">
                                        <CheckCircle2 className="w-3 h-3" /> Foto Terpasang
                                    </span>
                                )
                            )}
                        </div>

                        <div
                            onClick={() => {
                                if (!userImg && !isRecording) fileInputRef.current?.click()
                            }}
                            className={`relative z-10 w-full max-w-[360px] sm:max-w-[440px] md:max-w-none mx-auto aspect-[4/5] bg-[var(--mk-light)] overflow-hidden border-2 border-[var(--mk-ink)] rounded-xl sm:rounded-2xl shadow-inner transition-all ${
                                isRecording
                                    ? 'pointer-events-none opacity-95'
                                    : userImg
                                        ? 'cursor-move active:cursor-grabbing'
                                        : 'cursor-pointer group'
                            }`}
                        >
                            <canvas
                                ref={canvasRef}
                                onMouseDown={onPointerDown}
                                onMouseMove={onPointerMove}
                                onMouseUp={onPointerUp}
                                onMouseLeave={onPointerUp}
                                onTouchStart={onPointerDown}
                                onTouchMove={onPointerMove}
                                onTouchEnd={onPointerUp}
                                className="w-full h-full object-contain touch-none"
                            />

                            {!userImg && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--mk-light)]/55 backdrop-blur-[2px] p-4 sm:p-6 text-center">
                                    <div className="bg-white border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] group-hover:-translate-y-1 group-hover:shadow-[6px_6px_0_var(--mk-ink)] transition-all p-4 sm:p-5 rounded-xl flex flex-col items-center relative overflow-hidden max-w-[240px]">
                                        <div className="absolute top-0 left-0 w-full h-2 bg-[var(--mk-maroon)]"></div>
                                        <div className="w-11 h-11 rounded-full bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] flex items-center justify-center mt-2 mb-3">
                                            <Upload className="w-5 h-5 text-[var(--mk-ink)] stroke-[2.5px]" />
                                        </div>
                                        <p className="font-black text-xs sm:text-sm uppercase text-[var(--mk-ink)] font-display tracking-wide">
                                            Tap untuk Upload Foto
                                        </p>
                                        <p className="text-[10px] sm:text-xs mt-1 font-medium text-[var(--mk-ink)]/70 leading-snug">
                                            Klik di sini atau gunakan tombol Pilih Foto
                                        </p>
                                    </div>
                                </div>
                            )}

                            {isRecording && (
                                <div className="absolute inset-x-3 bottom-3 bg-white/95 backdrop-blur-sm border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] p-3 rounded-xl">
                                    <div className="flex items-center justify-between text-[11px] font-black uppercase text-[var(--mk-ink)] font-display mb-1.5">
                                        <span>Merekam Animasi Twibbon...</span>
                                        <span>{recordProgress}%</span>
                                    </div>
                                    <div className="w-full h-2.5 bg-[var(--mk-light)] border border-[var(--mk-ink)] rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-[var(--mk-orange)] transition-all duration-200"
                                            style={{ width: `${recordProgress}%` }}
                                        ></div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {userImg && !isRecording && (
                            <div className="mt-3 sm:mt-4 flex items-center justify-center gap-2 text-[10px] sm:text-xs font-bold text-[var(--mk-ink)]/70 uppercase tracking-wider bg-[var(--mk-light)] py-2 px-3 rounded-lg border-2 border-[var(--mk-ink)]/20 border-dashed relative z-10 text-center">
                                <Move className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[var(--mk-maroon)]" />
                                <span>Sentuh & geser foto langsung pada area preview</span>
                            </div>
                        )}
                    </div>

                    <div className="md:col-span-6 lg:col-span-5 space-y-5 sm:space-y-6">
                        <div
                            className={`bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] relative overflow-hidden transition-opacity ${
                                isRecording ? 'opacity-50 pointer-events-none' : ''
                            }`}
                        >
                            <div className="absolute top-0 right-0 w-12 h-12 bg-[var(--mk-light)] border-l-2 border-b-2 border-[var(--mk-ink)] rounded-bl-2xl pointer-events-none"></div>

                            <h3 className="relative z-10 font-black text-base sm:text-xl uppercase tracking-wider text-[var(--mk-ink)] font-display mb-3.5 sm:mb-4 flex items-center gap-2.5 sm:gap-3">
                                <span className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[var(--mk-ink)] text-white text-xs sm:text-sm shrink-0">
                                    1
                                </span>
                                Pilih Foto
                            </h3>
                            <label className="relative z-10 flex items-center justify-center gap-2.5 w-full min-h-[48px] py-3.5 px-4 bg-[var(--mk-yellow)] text-[var(--mk-ink)] text-xs sm:text-sm font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0_var(--mk-ink)] active:translate-y-0 active:shadow-none transition-all cursor-pointer font-display">
                                <Upload className="w-4 h-4 sm:w-5 sm:h-5 stroke-[3px]" />
                                {userImg ? 'Ganti Foto Lain' : 'Upload Foto Sekarang'}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleImageUpload}
                                    className="hidden"
                                />
                            </label>
                        </div>

                        {userImg && (
                            <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] relative overflow-hidden animate-in fade-in slide-in-from-bottom-4">
                                <div className="relative z-10 flex items-center justify-between gap-2 mb-4 sm:mb-5">
                                    <h3 className="font-black text-base sm:text-xl uppercase tracking-wider text-[var(--mk-ink)] font-display flex items-center gap-2.5 sm:gap-3">
                                        <span
                                            className={`flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full text-white text-xs sm:text-sm shrink-0 ${
                                                isRecording ? 'bg-gray-400' : 'bg-[var(--mk-ink)]'
                                            }`}
                                        >
                                            2
                                        </span>
                                        {isRecording ? 'Memproses...' : 'Sesuaikan & Unduh'}
                                    </h3>

                                    {!isRecording && (
                                        <button
                                            type="button"
                                            onClick={() => resetTransform(userImg)}
                                            title="Kembalikan posisi & ukuran awal"
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-black uppercase tracking-wider bg-[var(--mk-light)] text-[var(--mk-ink)] border-2 border-[var(--mk-ink)] rounded-lg hover:bg-[var(--mk-yellow)] transition-colors font-display"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5" /> Reset
                                        </button>
                                    )}
                                </div>

                                <div
                                    className={`relative z-10 mb-5 sm:mb-6 bg-[var(--mk-light)] p-3.5 sm:p-4 rounded-xl border-2 border-[var(--mk-ink)]/20 transition-opacity ${
                                        isRecording ? 'opacity-50 pointer-events-none' : ''
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-2.5">
                                        <label className="flex items-center gap-1.5 text-xs font-black text-[var(--mk-ink)] uppercase tracking-wider font-display">
                                            <ZoomIn className="w-4 h-4 text-[var(--mk-orange)]" /> Ukuran Foto
                                        </label>
                                        <span className="text-xs font-black text-[var(--mk-maroon)] bg-white px-2 py-0.5 rounded border border-[var(--mk-ink)]/20">
                                            {zoomPercentage}%
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => adjustZoom(-baseScale * 0.1)}
                                            aria-label="Perkecil foto"
                                            className="w-9 h-9 rounded-lg bg-white border-2 border-[var(--mk-ink)] flex items-center justify-center text-[var(--mk-ink)] hover:bg-[var(--mk-yellow)] active:scale-95 transition-all shrink-0"
                                        >
                                            <ZoomOut className="w-4 h-4 stroke-[2.5px]" />
                                        </button>

                                        <input
                                            type="range"
                                            min={baseScale * 0.4}
                                            max={baseScale * 3.5}
                                            step={0.005}
                                            value={scale}
                                            onChange={(e) => setScale(parseFloat(e.target.value))}
                                            className="w-full h-2.5 bg-[var(--mk-ink)]/20 rounded-lg appearance-none cursor-pointer accent-[var(--mk-maroon)]"
                                        />

                                        <button
                                            type="button"
                                            onClick={() => adjustZoom(baseScale * 0.1)}
                                            aria-label="Perbesar foto"
                                            className="w-9 h-9 rounded-lg bg-white border-2 border-[var(--mk-ink)] flex items-center justify-center text-[var(--mk-ink)] hover:bg-[var(--mk-yellow)] active:scale-95 transition-all shrink-0"
                                        >
                                            <ZoomIn className="w-4 h-4 stroke-[2.5px]" />
                                        </button>
                                    </div>
                                </div>

                                <button
                                    onClick={downloadTwibbonVideo}
                                    disabled={isRecording}
                                    className={`relative z-10 w-full min-h-[50px] flex items-center justify-center gap-2.5 py-3.5 px-4 text-white text-xs sm:text-sm font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] transition-all font-display ${
                                        isRecording
                                            ? 'bg-gray-500 cursor-not-allowed shadow-none translate-y-0'
                                            : 'bg-[var(--mk-orange)] shadow-[4px_4px_0_var(--mk-ink)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0_var(--mk-ink)] active:translate-y-0 active:shadow-none cursor-pointer'
                                    }`}
                                >
                                    {isRecording ? (
                                        <>
                                            <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin stroke-[3px]" />
                                            <span>Merekam Video ({recordProgress}%)...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Download className="w-4 h-4 sm:w-5 sm:h-5 stroke-[3px]" />
                                            <span>Download Video Twibbon</span>
                                        </>
                                    )}
                                </button>

                                <p className="relative z-10 text-center text-[10px] sm:text-[11px] mt-3 font-bold text-[var(--mk-ink)]/60 leading-relaxed">
                                    {isRecording
                                        ? 'Jangan tutup atau pindah tab browser hingga video selesai diunduh otomatis.'
                                        : 'Hasil berupa video animasi (4:5). Proses unduh memakan waktu ±25 detik.'}
                                </p>
                            </div>
                        )}

                        <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] relative overflow-hidden">
                            <div
                                className="absolute bottom-0 left-0 w-full h-12 opacity-[0.04] pointer-events-none"
                                style={{
                                    backgroundImage:
                                        'repeating-linear-gradient(45deg, var(--mk-ink) 0, var(--mk-ink) 2px, transparent 2px, transparent 8px)'
                                }}
                            ></div>

                            <h3 className="relative z-10 font-black text-base sm:text-xl uppercase tracking-wider text-[var(--mk-ink)] font-display mb-4 flex items-center gap-2.5 sm:gap-3">
                                <span className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[var(--mk-maroon)] text-white text-xs sm:text-sm shrink-0">
                                    {userImg ? '3' : '2'}
                                </span>
                                Buat Caption
                            </h3>

                            <div className="relative z-10 space-y-3.5 sm:space-y-4 mb-5">
                                <div>
                                    <label className="block text-xs font-black text-[var(--mk-ink)] uppercase tracking-wider font-display mb-1.5">
                                        Nama Lengkap <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Contoh: Abidzar Dzakwan Sahudi"
                                        value={nama}
                                        onChange={handleInputChange(setNama)}
                                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-medium text-[var(--mk-ink)] bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--mk-yellow)]"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-[var(--mk-ink)] uppercase tracking-wider font-display mb-1.5">
                                        Program Studi <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Contoh: S1 Informatika"
                                        value={prodi}
                                        onChange={handleInputChange(setProdi)}
                                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-medium text-[var(--mk-ink)] bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--mk-yellow)]"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-[var(--mk-ink)] uppercase tracking-wider font-display mb-1.5">
                                        Quotes / Motivasi Terbaikmu <span className="text-red-500">*</span>
                                    </label>
                                    <textarea
                                        rows={3}
                                        placeholder="Tulis motivasi atau quotes terbaikmu..."
                                        value={quotes}
                                        onChange={handleInputChange(setQuotes)}
                                        className="w-full px-3.5 py-2.5 text-sm font-medium text-[var(--mk-ink)] bg-[var(--mk-light)] border-2 border-[var(--mk-ink)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--mk-yellow)] resize-none"
                                    />
                                </div>
                            </div>

                            {!isCaptionGenerated ? (
                                <button
                                    type="button"
                                    onClick={() => setIsCaptionGenerated(true)}
                                    disabled={!isFormValid}
                                    className={`relative z-10 w-full min-h-[48px] flex items-center justify-center gap-2.5 py-3.5 px-4 text-xs sm:text-sm font-black uppercase tracking-widest rounded-xl border-2 transition-all font-display ${
                                        isFormValid
                                            ? 'bg-[var(--mk-ink)] text-white border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-orange)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0_var(--mk-orange)] active:translate-y-0 active:shadow-none cursor-pointer'
                                            : 'bg-gray-200 text-gray-400 border-gray-300 cursor-not-allowed'
                                    }`}
                                >
                                    <LayoutTemplate className="w-4 h-4 sm:w-5 sm:h-5" />
                                    <span>{isFormValid ? 'Buat Caption Sekarang' : 'Lengkapi Data di Atas'}</span>
                                </button>
                            ) : (
                                <div className="relative z-10 animate-in fade-in slide-in-from-top-2">
                                    <div className="bg-[var(--mk-light)] p-3.5 sm:p-4 rounded-xl border-2 border-dashed border-[var(--mk-ink)]/40 mb-3.5 sm:mb-4">
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-[var(--mk-ink)]/60 font-display">
                                                <MessageSquareQuote className="w-3.5 h-3.5 text-[var(--mk-maroon)]" /> Hasil Caption
                                            </div>
                                        </div>
                                        <p className="text-xs sm:text-sm text-[var(--mk-ink)] font-medium whitespace-pre-line leading-relaxed select-all">
                                            {generatedCaption}
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleCopyCaption}
                                        className={`w-full min-h-[48px] flex items-center justify-center gap-2.5 py-3.5 px-4 text-xs sm:text-sm font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] transition-all font-display cursor-pointer ${
                                            isCopied
                                                ? 'bg-emerald-500 text-white shadow-[2px_2px_0_var(--mk-ink)] translate-y-0.5'
                                                : 'bg-[var(--mk-yellow)] text-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0_var(--mk-ink)] active:translate-y-0 active:shadow-none'
                                        }`}
                                    >
                                        {isCopied ? (
                                            <>
                                                <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[3px]" />
                                                <span>Caption Tersalin!</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="w-4 h-4 sm:w-5 sm:h-5 stroke-[3px]" />
                                                <span>Salin Caption</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}