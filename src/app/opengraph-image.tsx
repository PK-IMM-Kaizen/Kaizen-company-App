import { ImageResponse } from 'next/og'

export const alt = 'PK IMM Kaizen — Fakultas Teknik Universitas Muhammadiyah Surabaya'
export const size = {
    width: 1200,
    height: 630,
}
export const contentType = 'image/png'

export default function OpenGraphImage() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '64px 72px',
                    background: 'linear-gradient(135deg, #120407 0%, #5A0816 55%, #8E0B22 100%)',
                    color: '#FFFFFF',
                    fontFamily: 'sans-serif',
                    position: 'relative',
                }}
            >
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '16px',
                    }}
                >
                    <div
                        style={{
                            background: '#F5C400',
                            color: '#120407',
                            padding: '10px 22px',
                            borderRadius: '999px',
                            fontSize: 22,
                            fontWeight: 800,
                            letterSpacing: '0.08em',
                            textTransform: 'uppercase',
                        }}
                    >
                        Website Resmi
                    </div>
                    <div
                        style={{
                            fontSize: 22,
                            color: 'rgba(255,255,255,0.8)',
                            fontWeight: 600,
                        }}
                    >
                        www.imm-kaizen.org
                    </div>
                </div>

                <div
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '20px',
                        maxWidth: '960px',
                    }}
                >
                    <div
                        style={{
                            fontSize: 68,
                            fontWeight: 900,
                            lineHeight: 1.08,
                            letterSpacing: '-0.02em',
                        }}
                    >
                        PK IMM KAIZEN
                    </div>
                    <div
                        style={{
                            fontSize: 32,
                            fontWeight: 600,
                            color: '#F5C400',
                            lineHeight: 1.3,
                        }}
                    >
                        Ikatan Mahasiswa Muhammadiyah — Fakultas Teknik UMSURA
                    </div>
                    <div
                        style={{
                            fontSize: 24,
                            color: 'rgba(255,255,255,0.82)',
                            lineHeight: 1.45,
                        }}
                    >
                        Pusat Informasi, Kaderisasi, Berita, dan Media Pergerakan Komisariat Kaizen.
                    </div>
                </div>

                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderTop: '2px solid rgba(245, 196, 0, 0.35)',
                        paddingTop: '24px',
                        fontSize: 20,
                        color: 'rgba(255,255,255,0.75)',
                    }}
                >
                    <div>Universitas Muhammadiyah Surabaya</div>
                    <div style={{ color: '#F5C400', fontWeight: 700 }}>
                        Bergerak • Berprestasi • Berkontribusi
                    </div>
                </div>
            </div>
        ),
        {
            ...size,
        }
    )
}
