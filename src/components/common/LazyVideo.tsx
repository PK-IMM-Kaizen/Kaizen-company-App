'use client'

import { useEffect, useRef, type ComponentProps } from 'react'

// Video autoplay yang baru diunduh saat mendekati layar (preload="none"), supaya file video
// besar tidak memperlambat pemuatan awal halaman. Perilaku sama: muted, loop, autoplay.
export default function LazyVideo(props: Omit<ComponentProps<'video'>, 'autoPlay' | 'preload'>) {
    const ref = useRef<HTMLVideoElement>(null)

    useEffect(() => {
        const video = ref.current
        if (!video) return
        const observer = new IntersectionObserver(
            entries => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        video.play().catch(() => {})
                    } else if (!video.paused) {
                        video.pause()
                    }
                }
            },
            { rootMargin: '200px' }
        )
        observer.observe(video)
        return () => observer.disconnect()
    }, [])

    return <video ref={ref} preload="none" {...props} />
}
