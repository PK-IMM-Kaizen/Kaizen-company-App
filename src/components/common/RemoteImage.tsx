import Image from 'next/image'
import type { ComponentProps } from 'react'

// Foto dari Supabase Storage sering diunggah berukuran asli (bisa >1 MB).
// Untuk host yang diizinkan di next.config.ts (images.remotePatterns), next/image
// mengirim versi yang sudah diperkecil + WebP/AVIF; URL lain tetap memakai <img> biasa
// (next/image akan error untuk host yang tidak terdaftar).
const OPTIMIZABLE_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL || ''}/storage/v1/object/public/`

type Props = Omit<ComponentProps<'img'>, 'src' | 'alt' | 'width' | 'height'> & {
    src: string
    alt: string
    /** Lebar tampilan maksimum (px) untuk memilih ukuran file, mis. 400 untuk kartu. */
    width: number
    height: number
    sizes?: string
}

export default function RemoteImage({ src, alt, width, height, sizes, ...rest }: Props) {
    const canOptimize =
        src.startsWith('/') ||
        src.startsWith('https://pwmu.co/wp-content/uploads/') ||
        (OPTIMIZABLE_PREFIX.length > '/storage/v1/object/public/'.length && src.startsWith(OPTIMIZABLE_PREFIX))

    if (canOptimize) {
        return (
            <Image
                src={src}
                alt={alt}
                width={width}
                height={height}
                sizes={sizes ?? `${width}px`}
                {...(rest as Omit<ComponentProps<typeof Image>, 'src' | 'alt' | 'width' | 'height'>)}
            />
        )
    }

    // eslint-disable-next-line @next/next/no-img-element -- host di luar remotePatterns
    return <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" {...rest} />
}
