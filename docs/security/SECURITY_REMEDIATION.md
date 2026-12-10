# Security Remediation

All changes are **local and uncommitted**. Nothing was deployed and nothing was run against the production database. Finding IDs refer to [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

## 1. Changes implemented

| Finding | Change | Files |
|---|---|---|
| KZN-01, KZN-16 | `next` and `eslint-config-next` 16.3.5 → **16.5.1** (pinned exact; latest stable, same major), then `npm audit fix` (non-breaking transitive updates only) | `package.json`, `package-lock.json` |
| KZN-03 | Proxy now (a) fails closed if Supabase env is missing, (b) requires a `profiles.role` of `admin`/`superadmin`, (c) sends non-superadmins away from `/dashboard/{organisasi,users,pengaturan-web}` | `src/proxy.ts`, `src/lib/roles.ts` (new) |
| KZN-03 | Login API no longer defaults a missing profile to `admin`; accounts without a dashboard role are signed out and get the generic "invalid credentials" error (counts as a failed attempt) | `src/app/api/auth/login/route.ts` |
| KZN-08 | Login audit rows are written with the service-role client, so anon needs no INSERT on `system_logs` | `src/app/api/auth/login/route.ts`, `src/lib/supabase/admin.ts` (new) |
| KZN-04 | DAD uploads use `crypto.randomUUID()` object names instead of `<timestamp>-<name>` | `src/app/(public)/daftar-dad/page.tsx` |
| KZN-04 | Admin DAD page loads payment proofs through **signed URLs** (1 h, batched `createSignedUrls`). It falls back to the old public URL if signing fails, so it keeps working before the migration | `src/app/(admin)/dashboard/daftar-dad/page.tsx` |
| KZN-05 | New `serializeJsonLd()` escapes `<` in all three JSON-LD scripts | `src/lib/jsonLd.ts` (new), `src/app/layout.tsx`, `src/app/(public)/berita/page.tsx`, `src/app/(public)/berita/[id]/page.tsx` |
| KZN-06 | Article detail queries filter `status = 'published'` | `src/app/(public)/berita/[id]/page.tsx` |
| KZN-11 | Guard-cookie HMAC secret: removed the anon-key and hard-coded fallbacks | `src/lib/loginGuard.ts` |
| KZN-12 | `/api/users`: Origin check on mutations, UUID validation, generic client errors (details logged server-side), password 8–72 chars, cannot demote own account, `no-store`, shared lazy admin client | `src/app/api/users/route.ts` |
| KZN-13 | `Content-Security-Policy-Report-Only`, `X-XSS-Protection: 0`, `Cross-Origin-Opener-Policy: same-origin`, `poweredByHeader: false`, `Cache-Control: no-store` on `/api/*` | `next.config.ts` |
| KZN-02, 04, 06, 07, 08, 10 | **RLS + Storage migration** (written and tested locally, **NOT applied**) | `supabase/migrations/20261210000000_security_hardening.sql` |
| — | Read-only inspection queries for the live DB | `supabase/audit/01_inspect_current_security.sql` |
| — | Local RLS test harness (Docker Postgres) | `supabase/tests/rls/*` |

## 2. The migration in detail

Least-privilege access matrix, derived from every Supabase call in `src/`:

| Table / bucket | anon | self-signed-up user | admin | superadmin |
|---|---|---|---|---|
| `news` | read published | read published | full | full |
| `agendas`, `pengurus`, `divisions`, `alumni`, `products` | read | read | full | full |
| `aspirations` | insert (`status='unread'`, no note) | same | read/update/delete | same |
| `dad_registrations` | insert (pending, own-bucket photo URL, flat proof path) | same | read/update/delete | same |
| `site_settings` | read `is_dad_open`, `web_settings` | same | + write `is_dad_open` | write all |
| `organization_profile` | read | read | read | write |
| `system_logs` | – | – | read + append | read + append |
| `profiles` | – | read own row | read own row | read own row (all via `/api/users`) |
| app buckets (objects) | – | – | full | full |
| `dad_photos`, `dad_payments` | upload only (flat name) | upload only | full | full |

* Role checks go through `private.is_admin()` and `private.is_superadmin()`. Both are `SECURITY DEFINER` with `search_path = ''`, live in a schema PostgREST does not expose, and are wrapped in `(select …)` so Postgres evaluates them once per statement.
* The migration **drops every existing policy** on the 12 app tables, and every storage policy that names an app bucket or is not scoped to any bucket. Policies scoped only to other buckets are kept. Permissive policies combine with OR, so leaving an old `using (true)` in place would cancel the new rules.
* `dad_payments` is made **private** (5 MB; images and PDF). `dad_photos` gets a 10 MB limit (images). These match the client-side limits.
* `INSERT/UPDATE/DELETE` on `profiles` and `UPDATE/DELETE` on `system_logs` are revoked from `anon`/`authenticated`. The service role, used by `/api/users`, is unaffected.
* The whole file runs in one transaction and is idempotent (tested by applying it twice).

## 3. Dependencies

* Upgraded: `next` 16.5.1, `eslint-config-next` 16.5.1, plus transitive fixes from `npm audit fix`.
* **No new dependencies added.** Scanners ran from official Docker images and were not installed into the project. `npx tsx` was used once, ad hoc, to test the serializer; it is not in `package.json`.
* npm's install-script allowlist blocked `unrs-resolver`'s postinstall (ESLint resolver). Lint works without it, and it was left blocked.

## 4. Repositories and tools used

| Repository | Purpose | Assessment | Installed? |
|---|---|---|---|
| [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | secret scanning | official image, MIT, very active | No (Docker run) |
| [semgrep/semgrep](https://github.com/semgrep/semgrep) | SAST | official image, LGPL-2.1 engine with registry rules; ran with `--metrics=off`, so no code was uploaded | No (Docker run) |
| [OWASP/CheatSheetSeries](https://github.com/OWASP/CheatSheetSeries) | header values (X-XSS-Protection: 0), CSP, authorization guidance | CC-BY-SA, authoritative | n/a (docs) |
| [OWASP/ASVS](https://github.com/OWASP/ASVS) | V4 access control, V3 session requirements used for review | CC-BY-SA | n/a |
| [supabase/supabase](https://github.com/supabase/supabase) docs | RLS patterns (`(select auth.uid())`, security definer helpers in non-exposed schema), storage policies, signed URLs | official | n/a |
| [zaproxy/zaproxy](https://github.com/zaproxy/zaproxy) | DAST | **not run**: it needs a staging target, and running it against production is prohibited | No |
| Trivy | container/IaC scanning | **not used**: no container or IaC in the repo; npm audit covers dependencies | No |

## 5. Rollout order (required)

1. **Supabase dashboard → Authentication → Sign In / Providers → turn off "Allow new users to sign up".** This needs your approval, but it has no feature impact: admins are created through `/api/users` with the service role, which ignores this setting. It is the fastest containment for KZN-02.
2. Run `supabase/audit/01_inspect_current_security.sql` (read-only) and **save the output**. Check query 7: every real admin must have role `admin` or `superadmin`, otherwise the new login check locks them out. Check query 8 for self-registered accounts and review or delete them.
3. Deploy this code (preview first). It works with the current database.
4. Apply the migration to a **Supabase branch or staging project** and click through every dashboard page and both public forms.
5. Apply the migration to production (SQL editor or `supabase db push`) during a quiet period. To roll back, recreate the policies saved in step 2.
6. After about a week with no legitimate CSP reports in the browser console, rename the header to `Content-Security-Policy`.

## 6. Behaviour changes to expect

* An account with no profile row, or a role other than admin/superadmin, can no longer sign in to the dashboard.
* Payment-proof links in the dashboard and in the CSV export expire after 1 hour once the bucket is private. Reload the page to renew them.
* A failed DAD submission can no longer delete its own partial uploads, because anon has no DELETE. Orphaned files may accumulate; see recommendations.
* Each `/dashboard` navigation now does one extra small `profiles` query in the proxy.

## 7. Not remediated (see recommendations)

KZN-09 (shared rate limiting / CAPTCHA), KZN-10 (CAPTCHA on public forms), KZN-14 (missing `/api/users/status`), KZN-15 (trigger-based audit logs), KZN-17 (new API keys), KZN-18 (preview environment separation), and enforcing the CSP.
