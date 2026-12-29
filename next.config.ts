import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === 'development'
const supabaseOrigin = 'https://ujybcnivohugkynjatut.supabase.co'
const supabaseWs = 'wss://ujybcnivohugkynjatut.supabase.co'

// Enforced since O5 (29 Dec 2026), after Report-Only on production showed no resource outside this list
// on the 13 public pages. To roll back without other changes, rename the key to
// 'Content-Security-Policy-Report-Only'.
const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `img-src 'self' blob: data: ${supabaseOrigin} https://images.unsplash.com https://pwmu.co`,
    "font-src 'self' data: https://fonts.gstatic.com",
    // blob:/data: for the DAD ID card: fetch() of the photo preview (blob:) and of the toPng result (data:).
    `connect-src 'self' blob: data: ${supabaseOrigin} ${supabaseWs}`,
    `media-src 'self' blob: ${supabaseOrigin}`,
    "frame-src https://www.google.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
].join('; ')

const securityHeaders = [
    {
        key: 'X-Frame-Options',
        value: 'DENY',
    },
    {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
    },
    {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
    },
    {
        // OWASP: the legacy XSS auditor is removed from modern browsers and could itself be abused.
        key: 'X-XSS-Protection',
        value: '0',
    },
    {
        key: 'Permissions-Policy',
        value: 'camera=(self), microphone=(), geolocation=()',
    },
    {
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
    },
    {
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin',
    },
    {
        key: 'Content-Security-Policy',
        value: contentSecurityPolicy,
    },
];

const nextConfig: NextConfig = {
    poweredByHeader: false,
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'ujybcnivohugkynjatut.supabase.co',
                port: '',
                pathname: '/storage/v1/object/public/**',
            },
        ],
    },
    async headers() {
        return [
            {
                source: '/(.*)',
                headers: securityHeaders,
            },
            {
                source: '/api/:path*',
                headers: [{ key: 'Cache-Control', value: 'no-store' }],
            },
        ];
    },
};

export default nextConfig;
