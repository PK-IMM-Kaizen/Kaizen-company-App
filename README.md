# PK IMM Kaizen — Website & Dashboard

Portal digital PK IMM Kaizen: website publik organisasi, pendaftaran DAD online, kotak aspirasi, twibbon, katalog Kaizen Company/Ekowir, dan dashboard pengelolaan konten berbasis role.

Dibangun dengan **Next.js 16.5** (App Router, React 19, TypeScript, Tailwind CSS 4) dan **Supabase** (Auth, Postgres + RLS, Storage), di-hosting di **Vercel**.

## 📚 Dokumentasi

Semua dokumentasi ada di folder [`docs/`](docs/README.md):

| | |
|---|---|
| 📖 **Panduan pemakaian** | [Pengunjung](docs/guide/01-panduan-pengunjung.md) · [Admin](docs/guide/02-panduan-admin.md) · [Super Admin](docs/guide/03-panduan-superadmin.md) · [FAQ](docs/guide/04-faq-masalah-umum.md) |
| 🧭 **Produk** | [Product Discovery](docs/product/product-discovery.md) · [PRD](docs/product/PRD.md) · [SRS](docs/product/SRS.md) |
| 🛠️ **Teknis** | [Arsitektur](docs/technical/architecture.md) · [API](docs/technical/api-specification.md) · [Database](docs/technical/database-design.md) · [Development & Deployment](docs/technical/development-deployment.md) |
| 🔒 **Keamanan** | [Audit](docs/security/SECURITY_AUDIT.md) · [Perbaikan](docs/security/SECURITY_REMEDIATION.md) · [Pengujian](docs/security/SECURITY_TEST_REPORT.md) · [Rekomendasi](docs/security/SECURITY_RECOMMENDATIONS.md) |

## Fitur

**Publik:** Beranda (agenda, berita, BPH) · Profil · Bidang · Kepengurusan · Berita · Alumni · Kontak · Aspirasi (boleh anonim) · Pendaftaran DAD 4 langkah + ID card · Twibbon video · Kaizen Company (pesan via WhatsApp).

**Dashboard** (`/dashboard`, login di `/login`):
- **Admin:** berita, agenda, kepengurusan, bidang, alumni, produk Ekowir, verifikasi & ekspor pendaftar DAD, tindak lanjut aspirasi.
- **Super Admin:** + profil organisasi, akun pengurus, pengaturan web (maintenance, pengumuman, akses halaman admin).

## Mulai cepat

```bash
npm install
# buat .env.local (lihat docs/technical/development-deployment.md)
npm run dev        # http://localhost:3000
```

| Perintah | Fungsi |
|---|---|
| `npm run dev` | development |
| `npm run build` / `npm run start` | build & jalankan produksi |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | cek tipe |
| `bash supabase/tests/rls/run.sh` | uji RLS lokal (butuh Docker) |

Environment variable: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (**rahasia, server saja**), `LOGIN_GUARD_SECRET`.

## Struktur singkat

```text
src/app/(public)/        halaman publik
src/app/(admin)/dashboard/  dashboard admin
src/app/api/             /api/auth/login, /api/users
src/proxy.ts             cek sesi + role untuk /dashboard
src/lib/                 Supabase client, role, login guard, pengaturan web
supabase/                migrasi SQL, query audit, uji RLS
docs/                    dokumentasi
```

## Keamanan

Otorisasi data ditegakkan oleh RLS di `supabase/migrations/`. Migrasi diterapkan manual; urutannya ada di [dokumen perbaikan](docs/security/SECURITY_REMEDIATION.md#5-urutan-rollout-wajib). Laporkan masalah keamanan lewat [kebijakan keamanan organisasi](https://github.com/PK-IMM-Kaizen/.github/blob/main/SECURITY.md), bukan lewat issue publik.
