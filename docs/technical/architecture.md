# Arsitektur Sistem — PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10 · Dokumen terkait: [API](api-specification.md) · [Database](database-design.md) · [Development & Deployment](development-deployment.md)

## 1. Gambaran umum

| Lapisan | Teknologi |
|---|---|
| Framework | Next.js **16.5.1** (App Router), React 19.2.8, TypeScript 5 |
| Styling | Tailwind CSS 4.3, CSS variables (`globals.css`, `feed.css`, `Dad.module.css`) |
| Backend | Supabase: Auth, Postgres (+ RLS), Storage |
| Server Next.js | Proxy (`src/proxy.ts`) dan Route Handler `/api/auth/login`, `/api/users` |
| Hosting | Vercel |
| Library UI | lucide-react, react-icons, sweetalert2, qrcode.react, html-to-image |

Sebagian besar halaman adalah **Client Component** yang memanggil Supabase langsung dari browser dengan anon key. Karena itu, **RLS di database adalah lapisan otorisasi utama**. Proxy dan pengecekan role di UI hanya pertahanan tambahan.

```mermaid
flowchart LR
  B[Browser] -->|HTML/JS| V[Vercel: Next.js]
  B -->|anon key + sesi| SR[(Supabase REST / Postgres + RLS)]
  B -->|upload / public URL / signed URL| SS[Supabase Storage]
  V -->|proxy: cek sesi + role| SA[Supabase Auth]
  V -->|/api/users: service role| SR
  V -->|/api/auth/login| SA
  B --> W[WhatsApp / Google Maps / PWMU.CO]
```

## 2. Struktur folder

```text
src/
├── proxy.ts                      # Proxy Next 16: cek sesi + role untuk /dashboard, no-store
├── app/
│   ├── layout.tsx                # root layout, font, metadata, JSON-LD organisasi
│   ├── (public)/                 # halaman publik + PublicShell (Navbar, Footer, MaintenanceGuard)
│   │   ├── page.tsx              # beranda
│   │   ├── berita/               # daftar (server, ISR 5 mnt) + [id] detail (server)
│   │   ├── daftar-dad/           # form DAD 4 langkah, ID card, komponen pendukung
│   │   └── aspirasi, alumni, bidang, kepengurusan, kontak, profil
│   ├── (admin)/dashboard/        # dashboard + modul (client components)
│   ├── api/auth/login/route.ts   # login + lockout + log
│   ├── api/users/route.ts        # manajemen akun (superadmin, service role)
│   ├── kaizen-company/           # katalog produk
│   ├── twibbon/                  # generator twibbon video
│   ├── login/                    # halaman login
│   ├── opengraph-image.tsx, robots.ts, sitemap.ts
├── components/common/            # Navbar, Footer, Logo, MaintenanceGuard, PaginationBar
├── components/modules/           # QrCodeModal
├── lib/
│   ├── supabase/client.ts        # browser client
│   ├── supabase/server.ts        # server client (cookie sesi)
│   ├── supabase/admin.ts         # service-role client (HANYA server)
│   ├── roles.ts                  # role dashboard + path khusus superadmin
│   ├── loginGuard.ts             # rate limit & lockout login
│   ├── webSettings.ts            # daftar halaman + default pengaturan web
│   ├── agendaStatus.ts           # status agenda selesai (localStorage)
│   ├── jsonLd.ts, seo.ts, zip.ts      # seo.ts: metadata + data terstruktur (lihat seo.md)
│   ├── publicData.ts                 # ambil data publik di server untuk HTML awal
│   ├── brand.ts                      # logo loader + URL WhatsApp Channel, Instagram, email footer (satu sumber)
supabase/
├── migrations/                   # migrasi SQL (RLS + storage)
├── audit/                        # query inspeksi read-only
└── tests/rls/                    # uji RLS lokal (Docker)
docs/                             # dokumentasi (lihat docs/README.md)
```

## 3. Alur utama

### 3.1 Konten publik
```mermaid
sequenceDiagram
  participant U as Pengunjung
  participant UI as Halaman (browser)
  participant DB as Supabase (RLS)
  U->>UI: buka halaman
  UI->>DB: SELECT site_settings.web_settings (MaintenanceGuard)
  alt halaman maintenance
    UI-->>U: layar maintenance
  else aktif
    UI->>DB: SELECT konten (news published, agendas, pengurus, ...)
    DB-->>UI: baris yang diizinkan RLS
    UI-->>U: render
  end
```

### 3.2 Pendaftaran DAD
```mermaid
sequenceDiagram
  participant U as Calon peserta
  participant UI as /daftar-dad
  participant ST as Storage
  participant DB as Postgres
  UI->>DB: SELECT site_settings.is_dad_open
  U->>UI: isi 4 langkah + submit
  UI->>ST: upload foto → dad_photos/<uuid>.ext
  UI->>ST: upload bukti → dad_payments/<uuid>.ext
  UI->>DB: INSERT dad_registrations (status pending)
  DB-->>UI: OK
  UI-->>U: ID card + link grup WhatsApp
```

### 3.3 Login dan akses dashboard
```mermaid
sequenceDiagram
  participant A as Pengurus
  participant L as /api/auth/login
  participant P as proxy.ts
  participant S as Supabase Auth
  A->>L: POST email, password
  L->>L: cek origin, rate limit, lockout
  L->>S: signInWithPassword
  L->>S: baca profiles.role
  alt role admin/superadmin
    L-->>A: 200 {role} + cookie sesi
  else bukan role dashboard
    L->>S: signOut
    L-->>A: 401 generik
  end
  A->>P: GET /dashboard/...
  P->>S: getUser + profiles.role
  P-->>A: halaman / redirect /login / redirect /dashboard
```

### 3.4 Manajemen akun
`/dashboard/users` → `/api/users` (cek same-origin, sesi, role superadmin) → Supabase Auth Admin API dengan service role → update `profiles.role`.

## 4. Model keamanan

| Lapisan | Kontrol |
|---|---|
| Database | RLS per tabel + policy storage, fungsi `private.is_admin()` / `private.is_superadmin()` |
| Server Next.js | Proxy cek sesi + role; `/api/users` cek superadmin; login menolak akun tanpa role |
| HTTP | HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP, CSP (report-only), `no-store` untuk dashboard/API |
| UI | Menu difilter per role dan `adminPages` (kenyamanan, bukan keamanan) |

Detail: [dokumen keamanan](../security/SECURITY_AUDIT.md).

## 5. Pengaturan web runtime

Disimpan di `site_settings` (`key = 'web_settings'`, value JSON) dan dibaca setiap navigasi:

| Field | Fungsi |
|---|---|
| `globalMaintenance` | semua halaman publik maintenance |
| `pages[path]` | aktif/nonaktif per halaman publik |
| `adminPages[path]` | halaman dashboard yang terlihat untuk role admin |
| `maintenanceTitle`, `maintenanceMessage` | teks layar maintenance |
| `showWhatsappSupport`, `whatsappNumber` | tombol bantuan WhatsApp di layar maintenance |
| `announcementEnabled`, `announcementText` | banner pengumuman |

`is_dad_open` disimpan sebagai key terpisah.

## 6. Integrasi eksternal
- **Supabase**: database, auth, storage.
- **WhatsApp** (`wa.me`, `chat.whatsapp.com`): pemesanan, kontak, grup peserta DAD.
- **WhatsApp Channel**: hanya tautan keluar (belum ada publikasi otomatis; WhatsApp tidak menyediakan API resmi untuk memposting ke Channel). URL disimpan di satu tempat, `WHATSAPP_CHANNEL_URL` di `src/lib/brand.ts`, dan dipakai oleh `components/common/Footer.tsx` (ikon WhatsApp), halaman Kontak (kartu "WhatsApp Channel"), dan `components/common/WhatsAppChannelCta.tsx` (CTA di detail berita). Bila pengelolaan Channel berganti, ubah konstanta itu lalu deploy ulang.
- **Google Maps Embed**: halaman Kontak.
- **Google Fonts**: diimpor di `globals.css`.
- **PWMU.CO**: sumber berita eksternal.
- **Unsplash**: gambar placeholder.

## 7. Keputusan desain
1. **BaaS-centric**: akses data langsung dari browser, dilindungi RLS.
2. **API server minimal**: hanya untuk operasi yang butuh service role (akun) atau kontrol khusus (login).
3. **Pengaturan tanpa deploy**: maintenance dan pengumuman dari database.
4. **Defense in depth**: role dicek di proxy, API, dan RLS.
