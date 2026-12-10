# SEO & Kecepatan Halaman

> Terakhir diperbarui: 2026-12-10

Dokumen ini menjelaskan pengaturan SEO website, hasil audit, dan langkah yang **harus dilakukan manual** agar website muncul di Google.

> **Penting:** tidak ada yang bisa menjamin peringkat #1 Google. Urutan hasil ditentukan algoritme Google berdasarkan relevansi, kualitas konten, tautan dari situs lain, dan kecepatan. Kode website hanya memastikan Google **bisa membaca dan memahami** setiap halaman dengan benar. Untuk pencarian nama sendiri ("PK IMM Kaizen", "IMM Kaizen UMSURA"), posisi teratas realistis karena tidak banyak situs lain yang bersaing.

## 1. Yang sudah diatur di kode

| Aspek | Implementasi | File |
|---|---|---|
| Judul & deskripsi per halaman | `buildMetadata()`; judul memakai pola `<Judul> \| PK IMM Kaizen` | `src/lib/seo.ts`, `layout.tsx` tiap halaman |
| Canonical URL | Setiap halaman punya canonical sendiri (root layout tidak lagi memberi canonical `/` ke semua halaman) | `buildMetadata()`, `berita/[id]/page.tsx` |
| Sitemap | `/sitemap.xml`: halaman statis + semua berita `published`, `lastmod` = tanggal update berita yang sebenarnya | `src/app/sitemap.ts` |
| Robots | `/robots.txt` mengizinkan semua halaman publik; memblokir `/dashboard`, `/api`, `/login` | `src/app/robots.ts` |
| Data terstruktur (schema.org) | `Organization` + `WebSite` (semua halaman), `BreadcrumbList` (semua halaman publik), `NewsArticle` (detail berita), `CollectionPage` (daftar berita), `AboutPage` (profil), `FAQPage` (beranda). Diketik dengan library open source [`schema-dts`](https://github.com/google/schema-dts) | `src/lib/seo.ts`, `src/components/common/JsonLd.tsx` |
| Konten di HTML awal | Beranda, Kepengurusan, Bidang, Alumni, Berita, Profil dirender di server (diperbarui ≤ 5 menit), jadi Google membaca isi tanpa menunggu JavaScript | `page.tsx` + `*Client.tsx`, `src/lib/publicData.ts`, `src/app/(public)/homeData.ts` |
| Halaman tidak ada | Status **404** asli + `noindex` (bukan halaman 200 "tidak ditemukan") | `src/app/not-found.tsx` |
| Open Graph / Twitter | Gambar 1200×630 (`/opengraph-image`), gambar sampul untuk berita | `src/app/opengraph-image.tsx` |
| Kecepatan | Favicon/logo dikecilkan (4,7 MB → 13–50 KB), font di-host sendiri (tanpa `@import` Google Fonts), foto Supabase lewat `next/image` (WebP, sesuai ukuran layar), video beranda dimuat saat terlihat, latar hero dikecilkan (1,4 MB → 253 KB) | `src/components/common/RemoteImage.tsx`, `LazyVideo.tsx`, `public/img/logo/*`, `globals.css` |

## 2. Hasil audit Lighthouse (lokal, simulasi HP)

Diukur dengan [Lighthouse](https://github.com/GoogleChrome/lighthouse) 12 pada build produksi lokal (`npm run build && npm start`).

| Halaman | SEO | Performa sebelum → sesudah | LCP sebelum → sesudah | Ukuran halaman sebelum → sesudah |
|---|---|---|---|---|
| Beranda | 100 | 57 → 56* | 21,7 s → 7,3 s | 8,2 MB → 1,0 MB |
| Profil | 100 | 58 → 63 | 29,2 s → 5,3 s | 5,4 MB → 0,65 MB |
| Berita | 100 | 55 → 63 | 32,5 s → 6,9 s | – → 2,3 MB |
| Detail berita | 100 | 60 → 78 | 29,6 s → 4,6 s | – → 0,7 MB |
| Kepengurusan | 100 | 53 → 69 | 33,4 s → 5,7 s | 2,6 MB → 0,7 MB |

\* Skor performa beranda tertahan oleh banyak gambar dan animasi di atas layar; LCP dan ukurannya sudah turun drastis. Angka lab bervariasi antar-run; data lapangan yang sebenarnya dilihat di Search Console → *Core Web Vitals*.

Cara mengulang: lihat bagian 5.

## 3. Langkah manual (wajib, oleh pengelola)

Website sudah terverifikasi di Google Search Console (meta `google-site-verification` ada di `src/app/layout.tsx`).

1. **Search Console → Sitemaps**: kirim `https://www.imm-kaizen.org/sitemap.xml`.
2. **URL Inspection** → *Request indexing* untuk beranda, `/profil`, `/berita`, dan setiap berita baru.
3. **Google Business Profile** (business.google.com): daftarkan "PK IMM Kaizen" dengan alamat UMSURA dan tautan website. Ini yang memunculkan kotak info di samping hasil pencarian dan di Google Maps.
4. **Tautan dari situs lain (backlink)**: minta tautan ke `https://www.imm-kaizen.org` dari website UMSURA/Fakultas Teknik, PC IMM Surabaya, dan PWMU.co (di setiap berita yang dimuat), serta pasang di bio Instagram `@imm_kaizen`.
5. **Konsistensi nama**: pakai "PK IMM Kaizen" atau "IMM Kaizen UMSURA" di semua media sosial dan rilis berita.
6. **Rutin menulis berita** dengan judul yang jelas (mengandung nama kegiatan + "IMM Kaizen"), ringkasan (excerpt) terisi, dan gambar sampul.
7. Pantau **Search Console → Pages** (halaman yang belum terindeks) dan **Core Web Vitals** setiap bulan.

## 4. Tips saat menulis berita (admin)

- Judul ideal 50–70 karakter, sebutkan kegiatannya ("PK IMM Kaizen Gelar Pra-DAD …").
- Isi **ringkasan** 120–155 karakter; dipakai sebagai deskripsi di hasil Google.
- Selalu pasang **gambar sampul** (tampil di Google Discover & saat dibagikan ke WhatsApp).
- Jangan mengubah slug berita yang sudah terbit (tautan lama akan 404).

## 5. Pengujian

```bash
npm run build && npx next start -p 3125
npx lighthouse@12 http://localhost:3125/profil --only-categories=seo,performance --chrome-flags="--headless=new" --view
```

Validasi data terstruktur di produksi: [Rich Results Test](https://search.google.com/test/rich-results) dan [Schema Markup Validator](https://validator.schema.org/).

## 6. Catatan

- Satu entri **Bidang** di database memakai foto `/img/divisions/organisasi.jpg` yang tidak ada di repo (404, gambar disembunyikan otomatis). Unggah ulang fotonya lewat dashboard Bidang.
- Gambar dari host luar (mis. sampul berita dari **pwmu.co**) **tidak** dilewatkan ke image optimizer Vercel karena pwmu.co menolak permintaan dari server Vercel (HTTP 502). Gambar itu dimuat langsung oleh browser (`src/lib/imageHosts.ts`). Yang dioptimasi hanya file lokal dan Supabase Storage.
- CSP masih *Report-Only* (lihat dokumen keamanan); peringatan `upgrade-insecure-requests` di konsol berasal dari situ dan tidak berpengaruh ke SEO.
- `FAQPage` sejak 2023 hanya ditampilkan Google sebagai hasil kaya untuk situs pemerintah/kesehatan; markup tetap valid dan membantu Google memahami konten.
