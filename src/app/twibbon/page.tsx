'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { Upload, Download, Image as ImageIcon, ZoomIn, Move, LayoutTemplate, Loader2 } from 'lucide-react'

export default function TwibbonGenerator() {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const videoRef = useRef<HTMLVideoElement>(null)
    const offscreenRef = useRef<HTMLCanvasElement | null>(null)
    const animationRef = useRef<number>(0)

    const [userImg, setUserImg] = useState<HTMLImageElement | null>(null)
    const [scale, setScale] = useState<number>(1)
    const [position, setPosition] = useState({ x: 0, y: 0 })
    const [isDragging, setIsDragging] = useState(false)
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
    const [isRecording, setIsRecording] = useState<boolean>(false)

    const CANVAS_WIDTH = 1080
    const CANVAS_HEIGHT = 1350

    useEffect(() => {
        offscreenRef.current = document.createElement('canvas')
        offscreenRef.current.width = CANVAS_WIDTH
        offscreenRef.current.height = CANVAS_HEIGHT
    }, [])

    useEffect(() => {
        if (videoRef.current && userImg) {
            videoRef.current.play().catch(() => console.log("Menunggu interaksi pengguna"));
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
            } catch (error) {
            }
        }

        animationRef.current = requestAnimationFrame(renderFrame)
    }, [userImg, scale, position])

    useEffect(() => {
        animationRef.current = requestAnimationFrame(renderFrame)
        return () => {
            if (animationRef.current) cancelAnimationFrame(animationRef.current)
        }
    }, [renderFrame])

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        const reader = new FileReader()
        reader.onload = (event) => {
            const img = new window.Image()
            img.src = event.target?.result as string
            img.onload = () => {
                setUserImg(img)
                const initialScale = Math.max(CANVAS_WIDTH / img.width, CANVAS_HEIGHT / img.height)
                setScale(initialScale)
                setPosition({
                    x: (CANVAS_WIDTH - img.width * initialScale) / 2,
                    y: (CANVAS_HEIGHT - img.height * initialScale) / 2
                })
            }
        }
        reader.readAsDataURL(file)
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

    return (
        <div className="w-full mk-bg-light min-h-screen font-sans selection:bg-[var(--mk-yellow)] selection:text-[var(--mk-ink)]">
            <video
                ref={videoRef}
                src="/twibbon/twibbon_magenta.mp4"
                autoPlay
                loop
                muted
                playsInline
                className="hidden"
            />

            <div className="bg-[var(--mk-maroon-deep)] pt-28 sm:pt-36 pb-32 sm:pb-40 relative z-0 border-b-4 border-[var(--mk-yellow)] overflow-hidden">
                <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, var(--mk-yellow) 1.5px, transparent 1.5px)', backgroundSize: '24px 24px' }}></div>
                <div className="relative max-w-5xl mx-auto px-4 sm:px-6 text-center">
                    <div className="inline-flex items-center justify-center gap-2 mb-6 bg-[var(--mk-yellow)] border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] px-4 py-2 rounded-xl text-[var(--mk-ink)] font-black uppercase tracking-widest text-xs sm:text-sm font-display">
                        <LayoutTemplate className="w-5 h-5" /> Generator Resmi
                    </div>
                    <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-white leading-tight sm:leading-tight tracking-tight font-display drop-shadow-[4px_4px_0_var(--mk-ink)] max-w-4xl mx-auto mb-4 uppercase">
                        Twibbon DAD 2026
                    </h1>
                    <p className="text-white/80 font-medium text-sm sm:text-base max-w-2xl mx-auto">
                        Darul Arqom Dasar Pimpinan Komisariat IMM Kaizen 2026. Unggah foto terbaikmu, sesuaikan, dan bagikan semangat otentik ke media sosial!
                    </p>
                </div>
            </div>

            <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-20 sm:-mt-24 relative z-10 mb-24">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">

                    <div className="lg:col-span-7 bg-white p-4 sm:p-6 rounded-3xl border-4 border-[var(--mk-ink)] shadow-[8px_8px_0_var(--mk-ink)]">
                        <div className="flex items-center justify-between mb-4 border-b-2 border-dashed border-[var(--mk-ink)]/20 pb-3">
                            <div className="flex items-center gap-2 text-[var(--mk-ink)] font-black uppercase tracking-wider font-display text-sm">
                                <ImageIcon className="w-5 h-5 text-[var(--mk-orange)]" /> Area Preview
                            </div>
                            {isRecording && (
                                <span className="flex items-center gap-2 bg-red-100 text-red-600 px-3 py-1 rounded-full text-xs font-black tracking-widest uppercase animate-pulse">
                                    <span className="w-2 h-2 rounded-full bg-red-600"></span> Merekam...
                                </span>
                            )}
                        </div>

                        <div className={`relative w-full aspect-[4/5] bg-[var(--mk-light)] overflow-hidden border-2 border-[var(--mk-ink)] rounded-2xl shadow-inner transition-all ${isRecording ? 'pointer-events-none opacity-90' : 'cursor-move'}`}>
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
                                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center bg-[var(--mk-light)]/50 backdrop-blur-sm p-6 text-center">
                                    <div className="bg-white border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] p-4 rounded-xl flex flex-col items-center">
                                        <ImageIcon className="w-10 h-10 mb-3 text-[var(--mk-ink)]/50" />
                                        <p className="font-black text-sm uppercase text-[var(--mk-ink)] font-display tracking-wide">Menunggu Foto</p>
                                        <p className="text-[10px] sm:text-xs mt-1 font-medium text-[var(--mk-ink)]/70">Silakan upload foto di panel kontrol</p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {userImg && !isRecording && (
                            <div className="mt-4 flex items-center justify-center gap-2 text-xs font-bold text-[var(--mk-ink)]/60 uppercase tracking-widest bg-[var(--mk-light)] py-2 rounded-lg border-2 border-[var(--mk-ink)]/20 border-dashed">
                                <Move className="w-4 h-4" /> Klik & Geser foto untuk menyesuaikan
                            </div>
                        )}
                    </div>

                    <div className="lg:col-span-5 space-y-6">
                        <div className={`bg-white p-6 rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] relative overflow-hidden group transition-opacity ${isRecording ? 'opacity-50 pointer-events-none' : ''}`}>
                            <h3 className="font-black text-lg sm:text-xl uppercase tracking-wider text-[var(--mk-ink)] font-display mb-4 flex items-center gap-3">
                                <span className="flex items-center justify-center w-8 h-8 rounded-full bg-[var(--mk-ink)] text-white text-sm">1</span>
                                Pilih Foto
                            </h3>
                            <label className="flex items-center justify-center gap-3 w-full py-4 px-4 bg-[var(--mk-yellow)] text-[var(--mk-ink)] text-sm font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] shadow-[4px_4px_0_var(--mk-ink)] hover:-translate-y-1 hover:shadow-[6px_6px_0_var(--mk-ink)] transition-all cursor-pointer font-display">
                                <Upload className="w-5 h-5 stroke-[3px]" />
                                {userImg ? 'Ganti Foto' : 'Upload Foto'}
                                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                            </label>
                        </div>

                        {userImg && (
                            <div className="bg-white p-6 rounded-3xl border-4 border-[var(--mk-ink)] shadow-[6px_6px_0_var(--mk-ink)] animate-in fade-in slide-in-from-bottom-4">
                                <h3 className="font-black text-lg sm:text-xl uppercase tracking-wider text-[var(--mk-ink)] font-display mb-5 flex items-center gap-3">
                                    <span className={`flex items-center justify-center w-8 h-8 rounded-full text-white text-sm ${isRecording ? 'bg-gray-400' : 'bg-[var(--mk-ink)]'}`}>2</span>
                                    {isRecording ? 'Merekam...' : 'Sesuaikan & Unduh'}
                                </h3>

                                <div className={`mb-6 bg-[var(--mk-light)] p-4 rounded-xl border-2 border-[var(--mk-ink)]/20 transition-opacity ${isRecording ? 'opacity-50 pointer-events-none' : ''}`}>
                                    <label className="flex items-center gap-2 text-xs font-black text-[var(--mk-ink)] mb-3 uppercase tracking-wider font-display">
                                        <ZoomIn className="w-4 h-4 text-[var(--mk-orange)]" /> Skala Zoom
                                    </label>
                                    <input
                                        type="range"
                                        min={0.1} max={3} step={0.01}
                                        value={scale}
                                        onChange={(e) => setScale(parseFloat(e.target.value))}
                                        className="w-full h-2 bg-[var(--mk-ink)]/20 rounded-lg appearance-none cursor-pointer accent-[var(--mk-maroon)]"
                                    />
                                </div>

                                <button
                                    onClick={downloadTwibbonVideo}
                                    disabled={isRecording}
                                    className={`w-full flex items-center justify-center gap-3 py-4 px-4 text-white text-sm font-black uppercase tracking-widest rounded-xl border-2 border-[var(--mk-ink)] transition-all font-display ${
                                        isRecording
                                            ? 'bg-gray-400 cursor-not-allowed shadow-none translate-y-0'
                                            : 'bg-[var(--mk-orange)] shadow-[4px_4px_0_var(--mk-ink)] hover:-translate-y-1 hover:shadow-[6px_6px_0_var(--mk-ink)] active:translate-y-0 active:shadow-none'
                                    }`}
                                >
                                    {isRecording ? (
                                        <>
                                            <Loader2 className="w-5 h-5 animate-spin stroke-[3px]" /> Tunggu Sebentar...
                                        </>
                                    ) : (
                                        <>
                                            <Download className="w-5 h-5 stroke-[3px]" /> Download Video
                                        </>
                                    )}
                                </button>

                                <p className="text-center text-[10px] mt-4 font-bold text-[var(--mk-ink)]/50 uppercase tracking-widest leading-relaxed">
                                    {isRecording
                                        ? "Sedang memproses video secara real-time. Mohon jangan tutup halaman ini."
                                        : "Merekam video membutuhkan waktu sesuai durasi aslinya."}
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}