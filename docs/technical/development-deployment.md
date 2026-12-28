# Development & Deployment — PK IMM Kaizen Web

> Terakhir diperbarui: 2026-12-10

## 1. Prasyarat
- Node.js 20 atau lebih baru (diuji dengan Node 24.19) dan npm.
- Akses ke project Supabase (URL, anon key, service-role key).
- Opsional: Docker Desktop untuk uji RLS dan scanner keamanan.

## 2. Instalasi lokal

```bash
git clone https://github.com/PK-IMM-Kaizen/Kaizen-company-App.git
cd Kaizen-company-App
npm install
```

## 3. Environment variable

Buat `.env.local` di root (file ini di-gitignore, **jangan di-commit**):

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
LOGIN_GUARD_SECRET=<32+ byte acak>
```

| Variabel | Dipakai di | Rahasia? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | tidak |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | tidak (publik, dilindungi RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | `/api/users`, log login (`src/lib/supabase/admin.ts`) | **YA**, melewati RLS, hanya di server |
| `LOGIN_GUARD_SECRET` | tanda tangan cookie lockout login | ya (opsional, disarankan) |

Buat secret acak: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

> Jangan pernah memberi prefix `NEXT_PUBLIC_` pada service-role key.

## 4. Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | server development di http://localhost:3000 |
| `npm run build` | build produksi |
| `npm run start` | jalankan hasil build |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | cek tipe TypeScript |
| `npm test` | unit test (`tests/*.test.mjs`, Node test runner, tanpa dependency) |
| `bash supabase/tests/rls/run.sh` | uji RLS di Postgres lokal (Docker) |

Catatan: Next.js di repo ini versi 16 dan punya perubahan dari versi sebelumnya (mis. `middleware` → `proxy`). Baca panduan di `node_modules/next/dist/docs/` sebelum mengubah konvensi framework (lihat `AGENTS.md`).

## 5. Database & migrasi

- Migrasi ada di `supabase/migrations/` dan dijalankan berurutan sesuai nama file. **Jangan** menjalankannya langsung ke produksi tanpa staging.
  - `20261210000000_security_hardening.sql`: RLS + storage (ikuti urutan rollout keamanan).
  - `20261211000000_agenda_completed.sql`: menambah kolom `agendas.is_completed` (aman, tidak mengubah data lama; jalankan sebelum/bersamaan dengan deploy fitur agenda selesai).
  - `20261212000000_dashboard_role_respects_ban.sql`: akun yang dinonaktifkan langsung kehilangan akses di RLS. **Wajib setelah** migrasi keamanan (memakai fungsi `private.dashboard_role`).
  - `20261228000000_profile_role_guard.sql`: akun yang mendaftar sendiri tidak bisa mendapat role dashboard; batas panjang aspirasi; default `aspirations.created_at`. **Wajib sebelum** deploy kode baru (form aspirasi baru tidak lagi mengirim `created_at`). Aman bagi kode lama.
  - `20261228000100_dad_server_registration.sql`: pendaftaran DAD hanya lewat server, `dad_photos` private, data DAD mengikuti "Akses Role Admin". **Hanya setelah** kode `/api/dad/register` ter-deploy.
  - Urutan produksi: migrasi `20261228000000` → deploy kode → migrasi `20261228000100`.
- Sebelum menerapkan migrasi keamanan, jalankan `supabase/audit/01_inspect_current_security.sql` (read-only) dan simpan hasilnya untuk rollback.
- Urutan lengkap: [SECURITY_REMEDIATION §5](../security/SECURITY_REMEDIATION.md#5-urutan-rollout-wajib).
- Setiap tabel atau bucket baru: aktifkan RLS di migrasi yang sama dan tambahkan pengujian ke `supabase/tests/rls/20_access_matrix.sql`.

## 6. Deployment (Vercel)

1. Hubungkan repository ke project Vercel (framework terdeteksi otomatis sebagai Next.js).
2. Isi environment variable di **Settings → Environment Variables**:
   - Production: semua variabel di §3.
   - Preview: sebaiknya project Supabase **staging** terpisah. Jangan memberi service-role key produksi ke Preview.
3. Aktifkan **Deployment Protection** untuk preview.
4. Push ke branch → Preview; merge ke `main` → Production.
5. Setelah deploy, cek: login, satu halaman tiap modul dashboard, form aspirasi, form DAD, dan header keamanan (`curl -I https://<domain>/login`).

Domain gambar Supabase di `next.config.ts` (`images.remotePatterns`, CSP) masih ditulis langsung untuk project `ujybcnivohugkynjatut`. Ubah juga di sana jika project Supabase berganti.

## 7. Checklist sebelum rilis
- [ ] `npx tsc --noEmit` lulus
- [ ] `npm test` lulus
- [ ] `npm run build` lulus
- [ ] `npm audit` tidak ada high/critical
- [ ] Jika ada perubahan SQL: `bash supabase/tests/rls/run.sh` 0 gagal, sudah diuji di staging
- [ ] Dokumen di `docs/` diperbarui bila fitur berubah

## 8. Pemindaian keamanan (opsional, Docker)

```bash
# secret di riwayat git
docker run --rm -v "$(pwd):/repo:ro" ghcr.io/gitleaks/gitleaks:latest git /repo --redact
# SAST
docker run --rm -v "$(pwd)/src:/src:ro" semgrep/semgrep semgrep scan --metrics=off \
  --config p/javascript --config p/typescript --config p/react --config p/nextjs --config p/owasp-top-ten /src
```
Di Git Bash Windows, tambahkan `MSYS_NO_PATHCONV=1` dan gunakan `$(pwd -W)`.
