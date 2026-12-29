# Dokumentasi PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10

## Struktur

```text
docs/
├── README.md                         ← halaman ini
├── guide/                            ← PANDUAN PEMAKAIAN (non-teknis)
│   ├── README.md                     daftar panduan + peta halaman
│   ├── 01-panduan-pengunjung.md      berita, DAD, twibbon, aspirasi, Kaizen Company
│   ├── 02-panduan-admin.md           login & semua modul dashboard admin
│   ├── 03-panduan-superadmin.md      akun, profil organisasi, pengaturan web, keamanan
│   └── 04-faq-masalah-umum.md        solusi masalah & cara melapor
├── product/                          ← DOKUMEN PRODUK
│   ├── product-discovery.md          masalah, persona, journey, risiko
│   ├── PRD.md                        kebutuhan produk (FR/NFR, prioritas)
│   └── SRS.md                        spesifikasi kebutuhan perangkat lunak (rinci & terukur)
├── technical/                        ← DOKUMEN TEKNIS
│   ├── architecture.md               arsitektur, struktur folder, alur, model keamanan
│   ├── api-specification.md          spesifikasi /api/auth/login & /api/users
│   ├── database-design.md            tabel, kolom, storage, hak akses RLS
│   ├── development-deployment.md     setup lokal, env, migrasi, deploy Vercel
│   └── seo.md                        SEO, data terstruktur, kecepatan, langkah Search Console
└── security/                         ← KEAMANAN
    ├── SECURITY_AUDIT.md             hasil audit & temuan KZN-01…18
    ├── SECURITY_REMEDIATION.md       perbaikan & urutan rollout
    ├── SECURITY_REMEDIATION_2026-12-28.md  remediasi lanjutan
    ├── SUPABASE_SECURITY_AUDIT.md          temuan Supabase yang ditutup + model akses
    ├── DAD_ORPHAN_RECONCILIATION.md        prosedur file DAD tanpa rujukan
    ├── DAD_STORAGE_RENAME_V1.md            prosedur rename file DAD ke UUID
    ├── SECURITY_TEST_REPORT.md       hasil pengujian
    ├── SECURITY_RECOMMENDATIONS.md   rekomendasi & checklist produksi
    └── rls-test-output.txt           output mentah uji RLS
```

File SQL ada di `supabase/` (migrasi, query audit, uji RLS).

## Mulai dari mana?

| Saya… | Baca |
|---|---|
| pengunjung / calon peserta DAD | [guide/01-panduan-pengunjung.md](guide/01-panduan-pengunjung.md) |
| pengurus dengan akun Admin | [guide/02-panduan-admin.md](guide/02-panduan-admin.md) |
| ingin website muncul di Google | [technical/seo.md](technical/seo.md) |
| Super Admin | [guide/03-panduan-superadmin.md](guide/03-panduan-superadmin.md) + [security/SECURITY_RECOMMENDATIONS.md](security/SECURITY_RECOMMENDATIONS.md) |
| developer baru | [technical/development-deployment.md](technical/development-deployment.md) → [technical/architecture.md](technical/architecture.md) |
| ingin tahu fitur & kebutuhan | [product/PRD.md](product/PRD.md) → [product/SRS.md](product/SRS.md) |

## Aturan pemeliharaan dokumen
- Ubah dokumen terkait **di commit yang sama** dengan perubahan fitur.
- Fitur baru: tambahkan FR di PRD, rincian di SRS, dan langkah pemakaian di `guide/`.
- Tabel/bucket baru: perbarui `database-design.md` dan uji RLS.
- Endpoint baru: perbarui `api-specification.md`.
