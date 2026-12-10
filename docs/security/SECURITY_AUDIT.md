# Security Audit — PK IMM Kaizen Web

**Date:** 2026-12-10 · **Scope:** this repository (branch `main` @ `6341f5d`) plus non-intrusive, read-only observation of the production Supabase project · **Status of fixes:** see [SECURITY_REMEDIATION.md](SECURITY_REMEDIATION.md)

## 1. Executive summary

The site is a Next.js app whose admin dashboard is almost entirely **client-side**: dashboard pages call Supabase straight from the browser with the public anon key. That makes **Postgres Row Level Security (RLS) the only real authorization layer** for content, personal data and settings. RLS policies are **not in the repository** and could not be inspected without database access, so their actual strength is **PENDING VERIFICATION**.

One configuration fact makes that gap urgent. **Public sign-up is enabled** on the production Supabase project (`/auth/v1/settings` → `disable_signup: false`). Anyone with an email address can therefore get an `authenticated` session. If any policy grants access to "authenticated users" (Supabase's dashboard templates do exactly this), a stranger can read DAD registrants' personal data and payment proofs, and can edit news, settings and other content.

Highest-risk confirmed issues:

1. **Next.js 16.3.5 had multiple published critical advisories**, including unauthenticated RCE in the Image Optimizer via SVG. The optimizer is allowed to fetch from the Supabase public storage that anonymous visitors can upload into, which makes the chain plausible. *Fixed (upgraded to 16.5.1).*
2. **Authorization was enforced only in the browser.** Role came from `localStorage`, the proxy checked only "logged in", and the login API defaulted any account without a profile to `admin`. *Fixed (defense-in-depth layer); the RLS migration is written and tested locally but not yet applied.*
3. **Stored XSS sink in JSON-LD:** news titles and excerpts were injected into `<script>` through `JSON.stringify` without escaping `<`. *Fixed.*
4. **Draft news was publicly reachable** by slug or by sequential numeric id. *Fixed.*
5. **Payment proofs** go to a bucket the code treats as public, under guessable names (`<timestamp>-<name>`). *Fixed in code; bucket made private by the migration (pending).*

No secrets were found in git history (83 commits) or in the client bundle. `npm audit` reported 12 vulnerabilities (2 critical); it reports 0 after remediation.

## 2. Architecture (as discovered)

| Layer | Detail |
|---|---|
| Framework | Next.js **16.3.5 → 16.5.1**, App Router, React 19.2.8, TypeScript 5, npm (lockfile v3) |
| Rendering | Public pages are mostly `'use client'` and query Supabase from the browser; `/berita`, `/berita/[id]` and `sitemap.ts` are server-rendered with the anon key |
| Server code | `src/proxy.ts` (Next 16 Proxy, formerly Middleware), Route Handlers `src/app/api/auth/login` and `src/app/api/users`. No Server Actions |
| Auth | Supabase Auth email + password through `@supabase/ssr` cookies. Roles in `public.profiles.role` (`admin`, `superadmin`) |
| Data | 12 tables: `profiles`, `news`, `agendas`, `pengurus`, `divisions`, `alumni`, `products`, `aspirations`, `dad_registrations`, `site_settings`, `organization_profile`, `system_logs` |
| Storage | 7 buckets: `alumni_photos`, `pengurus_photos`, `ekowir_images`, `organization-assets`, `news_images`, `dad_photos`, `dad_payments` |
| Keys | Legacy JWT `anon` key (browser) and legacy JWT `service_role` key (server only, `/api/users`) |
| Hosting | Vercel. No `vercel.json`, no CI workflows in repo. Dashboard settings not inspected |

### Roles and sensitive assets

* **Public visitor:** reads content; submits aspirations and DAD registrations (name, phone, NIM, address, date of birth, photo, payment proof).
* **admin:** manages content, DAD registrants and aspirations, and toggles DAD registration.
* **superadmin:** everything above plus organization profile, web settings and user accounts (`/api/users`, service role).
* **Most sensitive data:** `dad_registrations` (PII), `dad_payments` objects (financial documents), `aspirations` (possibly sensitive feedback), `profiles` (roles).

## 3. Attack surface

| Entry point | Auth | Enforced by |
|---|---|---|
| Supabase REST/Storage with anon key (all tables, buckets) | none / any signed-up user | **RLS only** |
| `POST /api/auth/login` | none | origin check, in-memory rate limit, Supabase Auth |
| `GET/POST/PATCH/DELETE /api/users` | superadmin | server-side session + role check, service role |
| `/dashboard/*` pages | session | proxy (now with role check); data access via RLS |
| `/_next/image` optimizer | none | `remotePatterns` → Supabase public storage |
| Supabase Auth `signUp` | none | **enabled** (confirmed) |

## 4. Tools and methods

| Tool | Version | Use |
|---|---|---|
| Manual code review | — | every route, the proxy, Supabase call sites, and render sinks |
| `npm audit` | npm 11 / Node 24.19.0 | dependency CVEs |
| gitleaks (`ghcr.io/gitleaks/gitleaks:latest`, Docker) | pulled 2026-12-10 | secrets in 83 commits and the working tree |
| Semgrep (`semgrep/semgrep`, Docker, `--metrics=off`) | 1.188.0 | SAST: `p/javascript p/typescript p/react p/nextjs p/secrets p/owasp-top-ten` |
| `tsc`, ESLint, `next build` | repo versions | quality and regressions |
| Postgres 17 in Docker + Supabase emulation | — | RLS policy tests (see test report) |
| Supabase `/auth/v1/settings` (public endpoint, anon key) | — | **only** production observation performed; read-only config, no user data |

References: [Next.js data security guide](https://nextjs.org/docs/app/guides/data-security), [Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy), [Next.js JSON-LD guide](https://nextjs.org/docs/app/guides/json-ld), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Supabase API keys](https://supabase.com/docs/guides/api/api-keys), [OWASP Top 10](https://owasp.org/Top10/), [OWASP Cheat Sheets](https://github.com/OWASP/CheatSheetSeries), [OWASP ASVS](https://github.com/OWASP/ASVS).

## 5. Findings

Severity: CRITICAL / HIGH / MEDIUM / LOW / INFO. C/I/A = confidentiality, integrity and availability impact.

### KZN-01 — Vulnerable Next.js version (multiple critical advisories) · CRITICAL · CONFIRMED VULNERABILITY
* **Component:** `package.json` (`next@16.3.5`)
* **Evidence:** `npm audit` listed GHSA-2464-fhr4-w9xw (unauthenticated RCE in Image Optimization via SVG), GHSA-7qx7-33qx-rqx2 (SVG rejection bypass), GHSA-cjq9-62q9-8jv4 (SSRF in Image Optimization), GHSA-vcvr-r3jv-pc5j (RCE in `next/og` ImageResponse) and 13 more.
* **Scenario:** `images.remotePatterns` allows `…supabase.co/storage/v1/object/public/**`. Anonymous visitors can upload into the public `dad_photos` bucket, and no MIME restriction is evident. An attacker could upload a crafted SVG and request `/_next/image?url=<that object>`. This is a plausible chain, **not exploited**. `/opengraph-image` is prerendered static, so the `next/og` issue is less exposed.
* **C/I/A:** High / High / High
* **Fix:** upgrade to 16.5.1 (done) and restrict bucket MIME types (migration).

### KZN-02 — Authorization rests on unverified RLS while public sign-up is enabled · CRITICAL (potential) · CONFIGURATION ISSUE + POTENTIAL VULNERABILITY
* **Component:** Supabase project configuration; all browser-side `supabase.from(...)` calls (e.g. `src/app/(admin)/dashboard/daftar-dad/page.tsx:180`, `.../berita/page.tsx:335`, `.../pengaturan-web/page.tsx:169`)
* **Evidence:** `disable_signup: false` (confirmed). No policies are in the repo. `Database Design.md` §2 itself notes that RLS policies are "not found in repository". The DAD admin page contains the message "Akses ditolak oleh RLS Supabase. Tambahkan policy DELETE pada tabel", which suggests policies were added ad hoc.
* **Scenario:** an attacker calls `supabase.auth.signUp()` with the public anon key, confirms their own email, then runs `select * from dad_registrations` or `update site_settings …` through the REST API. Whether this succeeds depends on the live policies: **NOT VERIFIED** (testing it on production was out of scope by rule).
* **C/I/A:** High / High / Medium (e.g. `web_settings.globalMaintenance = true` takes the site down)
* **Fix:** disable public sign-ups (manual, no feature impact), then apply the role-based RLS migration (written and tested locally).

### KZN-03 — Client-side-only role enforcement; missing profile defaulted to `admin` · HIGH · CONFIRMED VULNERABILITY (code)
* **Component:** `src/app/(admin)/dashboard/layout.tsx:113-122` (role from `localStorage`), `src/proxy.ts` (authentication only, and it **failed open** when env vars were missing), `src/app/api/auth/login/route.ts:227` (`profileData?.role || 'admin'`)
* **Scenario:** any authenticated account, including a self-registered one, could load every dashboard page, and anyone can set `localStorage.userRole = 'superadmin'`. Data exposure then depends on RLS (KZN-02).
* **C/I/A:** Medium / Medium / Low · **Fix:** done (proxy role check, login rejects accounts without a dashboard role). RLS remains the authoritative control.

### KZN-04 — Payment proofs publicly addressable with guessable names · HIGH · POTENTIAL VULNERABILITY
* **Component:** `src/app/(public)/daftar-dad/page.tsx:229-241`, `src/app/(admin)/dashboard/daftar-dad/page.tsx:169-185`
* **Evidence:** objects were named `${Date.now()}-${slugify(name)}.ext`, and the admin page builds `getPublicUrl('dad_payments', …)`. That implies the bucket is public; its actual `public` flag is **PENDING VERIFICATION** (audit query 9).
* **Scenario:** someone who knows a registrant's name and an approximate registration time can enumerate the URLs of payment receipts. With a permissive storage policy, they could also list the bucket.
* **C/I/A:** High / Low / Low · **Fix:** random UUID object names and signed URLs (done); private bucket and no anon SELECT/UPDATE/DELETE (migration).

### KZN-05 — Stored XSS sink in JSON-LD · MEDIUM · CONFIRMED VULNERABILITY (code)
* **Component:** `src/app/(public)/berita/[id]/page.tsx:278`, `src/app/(public)/berita/page.tsx:77`, `src/app/layout.tsx:161`
* **Evidence:** `dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}`, where `jsonLd` contains the news title and excerpt from the DB. `JSON.stringify` does not escape `</script>`. Semgrep did not flag this.
* **Scenario:** a news title `</script><script>…</script>` runs script for every visitor of the article. That needs news write access: an admin, or anyone at all if KZN-02 holds.
* **C/I/A:** Medium / Medium / Low · **Fix:** `serializeJsonLd()` escapes `<` as `<`, per the Next.js JSON-LD guide (done).

### KZN-06 — Draft news reachable publicly · MEDIUM · CONFIRMED VULNERABILITY (code)
* **Component:** `src/app/(public)/berita/[id]/page.tsx:56-72` queried by `slug` or `id` with no `status` filter. Ids are sequential integers.
* **Scenario:** fetching `/berita/1`, `/berita/2` and so on returns unpublished drafts, unless RLS already hides them (unverified).
* **C/I/A:** Medium / – / – · **Fix:** `.eq('status','published')` (done) and a matching RLS policy (migration).

### KZN-07 — Mass assignment on anonymous inserts · MEDIUM · POTENTIAL VULNERABILITY
* **Component:** `aspirations` and `dad_registrations` inserts from the browser
* **Scenario:** an attacker inserts an aspiration with `status='resolved'` and a fake `admin_note`. They can also insert a DAD registration with `status='verified'` (self-verification without payment) or a `foto_url` pointing at an attacker's server; the admin ZIP export then makes the admin's browser `fetch()` that URL. Policy content is not verified.
* **C/I/A:** Low / Medium / Low · **Fix:** `WITH CHECK` constraints in the migration.

### KZN-08 — Login audit log written with the anon client · MEDIUM · POTENTIAL VULNERABILITY
* **Component:** `src/app/api/auth/login/route.ts:22-40`. For failed logins there is no session, so the insert can only succeed if **anon may INSERT into `system_logs`**.
* **Scenario:** if so, anyone can forge or flood audit logs ("Super Admin menghapus …"), and the dashboard home page shows the latest logs. If not, failed-login logging silently never worked.
* **Fix:** log with the service-role client (done); the migration removes anon INSERT.

### KZN-09 — Login brute-force protection is per serverless instance · MEDIUM · CONFIRMED (design)
* **Component:** `src/lib/loginGuard.ts` (in-memory `Map`s on `globalThis`). On Vercel, each function instance has its own memory, and the guard cookie is attacker-controlled (they can drop it). The protection also covers only `/api/auth/login`. Supabase's `/auth/v1/token` endpoint is reachable directly with the anon key, so attackers can bypass it entirely, and it is limited only by Supabase's own Auth rate limits.
* **Fix:** **not changed** (needs infrastructure). See recommendations: Supabase Auth CAPTCHA, a shared rate-limit store, MFA for admins.

### KZN-10 — Unthrottled anonymous writes (spam / storage abuse) · MEDIUM · CONFIGURATION ISSUE
* **Component:** aspirations form, DAD form, anon storage uploads. There is no CAPTCHA and no server-side rate limit.
* **Fix:** partial. The migration adds bucket size and MIME limits; CAPTCHA is a recommendation.

### KZN-11 — Login-guard HMAC secret fell back to a public value · LOW · CONFIRMED
* **Component:** `src/lib/loginGuard.ts:42-48`. The fallback order was `LOGIN_GUARD_SECRET` → service-role key → **anon key (public)** → hard-coded string. A forged cookie can only *extend* the lockout, so impact is low.
* **Fix:** the public fallbacks were removed and a random per-instance secret is used instead (done).

### KZN-12 — `/api/users` hardening gaps · LOW · CONFIRMED
* **Component:** `src/app/api/users/route.ts`. Raw Supabase error messages went to the client; there was no Origin check (only SameSite=Lax cookies protected it); the `id` format was not validated; a superadmin could demote their own account; the 6-character minimum from older docs is now 8.
* **Fix:** done.

### KZN-13 — Missing CSP; deprecated `X-XSS-Protection: 1`; `X-Powered-By` exposed · LOW · CONFIGURATION ISSUE
* **Component:** `next.config.ts` · **Fix:** CSP shipped as **Report-Only**, `X-XSS-Protection: 0` (OWASP), `poweredByHeader: false`, COOP, and `no-store` on `/api/*` (done). Enforcing the CSP is pending observation.

### KZN-14 — Account "deactivate" toggle does nothing · LOW · CONFIRMED (functional, security-relevant)
* **Component:** `src/app/(admin)/dashboard/users/page.tsx:141` calls `PATCH /api/users/status`, which does not exist (404). A superadmin may believe an account is disabled when it is not.
* **Fix:** **not changed**; see recommendations. Use delete for now.

### KZN-15 — Admin activity logs are client-written and forgeable by admins · LOW · CONFIRMED (design)
* `admin_name` comes from `localStorage`. Any admin can write arbitrary log rows. Recommendation: write logs from DB triggers using `auth.uid()`.

### KZN-16 — Vulnerable dev/transitive dependencies · LOW · CONFIRMED
* cross-spawn (critical, Windows-only, build-time), sharp/libvips, source-map-js, zod, minimatch, typescript-eslint. **Fix:** `npm audit fix` (done, non-breaking).

### KZN-17 — Legacy JWT API keys · INFO
* Both keys are legacy JWTs (`role: anon` and `service_role`). Supabase recommends the newer publishable and secret keys, which can be rotated independently. This is not urgent; see recommendations.

### KZN-18 — Preview deployments likely use production data · INFO · NOT VERIFIED
* The production Supabase host is hard-coded in `next.config.ts`, and only one set of env var names exists. If Vercel Preview has the same env values, every preview branch has the production **service-role key**. Verify in Vercel → Settings → Environment Variables.

### False positives / non-issues
* **`javascript:` URLs in `href={item.pwmuUrl}` and similar:** React 19 blocks `javascript:` URLs, and the input is admin-only. FALSE POSITIVE (low residual).
* **Account enumeration on login:** responses are generic and timing has jitter. Not an issue.
* **SQL injection:** all queries go through supabase-js and PostgREST, which parameterises them; there is no raw SQL or RPC in the app. Not an issue.
* **Secrets in git:** gitleaks found 0 leaks in history. `.env.local` is gitignored and was never committed. The service-role key is absent from `.next/static`.
* **`X-Forwarded-For` spoofing:** on Vercel the platform sets this header to the real client IP. Not an issue on Vercel; it would be one if self-hosted.

## 6. Severity summary

| Severity | Count | IDs |
|---|---|---|
| CRITICAL | 2 | KZN-01 (confirmed), KZN-02 (potential) |
| HIGH | 2 | KZN-03, KZN-04 |
| MEDIUM | 6 | KZN-05 … KZN-10 |
| LOW | 6 | KZN-11 … KZN-16 |
| INFO | 2 | KZN-17, KZN-18 |
