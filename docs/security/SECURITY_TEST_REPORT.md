# Security Test Report

**Date:** 2026-12-10 · **Environment:** local Windows 11 workstation, Node 24.19.0, Docker Desktop. **No active test was run against production.** The only production request was a read of the public Supabase Auth settings endpoint.

## 1. Methodology

1. Static analysis: manual review, Semgrep, gitleaks, and `npm audit`.
2. Build and quality: `tsc --noEmit`, ESLint, and `next build`.
3. HTTP checks against a locally running production build (`next start`, port 3123). Every request either stopped before reaching Supabase or used no session.
4. Database: RLS tests in a throwaway `postgres:17-alpine` container. It emulates Supabase roles (`anon`, `authenticated`, `service_role`), `auth.uid()` (from `request.jwt.claims`) and the `storage` tables, using dummy users and rows only. Run it with `bash supabase/tests/rls/run.sh`; the full output is in [rls-test-output.txt](rls-test-output.txt).

The RLS "before" state is a **simulated** permissive baseline modelled on Supabase's dashboard policy templates. It is **not** the production state, which has not been inspected. It exists to prove that the migration replaces such policies.

## 2. Results

### 2.1 Static analysis

| Check | Before | After | Status |
|---|---|---|---|
| `npm audit` | 12 vulns (2 critical, 3 high, 7 moderate) | **0** | PASSED |
| gitleaks, git history (83 commits) | 0 leaks | 0 leaks | PASSED |
| gitleaks, working tree excl. `node_modules`/`.next` | 2 hits, both in `.env.local` (gitignored, never committed): expected | same | PASSED |
| Service-role key in client bundle (`.next/static`, 78 files) | n/a (no build) | 0 hits | PASSED |
| Semgrep 1.188.0, 6 rule packs | 0 findings / 95 files | 0 findings / 98 files | PASSED (note: it missed KZN-05, found manually) |

### 2.2 Build and quality

| Check | Result | Status |
|---|---|---|
| `tsc --noEmit` | 0 errors | PASSED |
| `next build` (16.5.1) | succeeded, 31 routes | PASSED |
| ESLint, whole project | 82 errors / 56 warnings, **all pre-existing** (mostly `no-explicit-any`); 0 introduced by this change (checked line by line against the diff) | PASSED (no regression) |
| Existing automated tests | none exist in the repo | NOT TESTED |

### 2.3 HTTP checks (local production build)

| Test | Expected | Actual | Status |
|---|---|---|---|
| Security headers on `/login` | XFO DENY, nosniff, Referrer-Policy, `X-XSS-Protection: 0`, Permissions-Policy, HSTS, COOP, CSP-Report-Only, no `X-Powered-By` | all present, `X-Powered-By` absent | PASSED |
| `GET /dashboard` with no session | redirect to /login | 307 → /login | PASSED |
| `GET /dashboard/users` with no session | redirect to /login | 307 → /login | PASSED |
| `GET /api/users` with no session | 401 | 401 `Unauthorized` | PASSED |
| `POST /api/users` with `Origin: https://evil.example` | 403 | 403 | PASSED |
| `DELETE /api/users` same-origin, no session | 401 | 401 | PASSED |
| `POST /api/auth/login` cross-origin | 403 | 403 | PASSED |
| Login honeypot | 400 + counts attempt | 400, `attemptsLeft: 2` | PASSED |
| `/api/*` caching | `no-store` | `Cache-Control: no-store` | PASSED |
| JSON-LD serializer with `</script><script>alert(1)</script>` | no `</script>` in output, JSON round-trips | `</script>…`, round-trip ok | PASSED |

### 2.4 RLS / Storage (local Postgres)

| Run | Pass | Fail |
|---|---|---|
| Simulated baseline (before migration) | 43 | **47** |
| After migration | **91** | **0** |
| Migration applied twice (idempotency) | succeeded | — |

What the 91 checks cover: anon reads (published vs draft news, PII, logs, profiles, non-public settings); anon mass-assignment attempts (pre-verified DAD, external photo URL, resolved aspiration, forged logs); anon storage (upload into folders or admin buckets, list/overwrite/delete proofs); a self-registered "member" account (role escalation, PII, content edits, settings, storage); an authenticated account without a profile; admin CRUD on every table and bucket, plus the superadmin-only boundaries; superadmin stored as `' SuperAdmin '` (normalisation); and structural checks (no unconditional write policy, global storage policy dropped, unrelated-bucket policy preserved, bucket private, `search_path` pinned).

Examples of baseline failures that the migration fixes: `anon | read dad_registrations PII`, `authenticated | stranger: escalate own role`, `stranger: change web_settings`, `anon | storage: list payment proofs`, `anon | forge system_logs`.

## 3. Not tested / blocked

| Area | Status | Reason |
|---|---|---|
| Live production RLS policies | BLOCKED | Needs DB access; testing on production is prohibited. Run `supabase/audit/01_inspect_current_security.sql` |
| Migration against the real schema | NOT TESTED | Column types are inferred from code. Must be applied to a Supabase branch or staging first |
| Supabase Storage service behaviour (MIME/size enforcement, signed URLs) | NOT TESTED | The local emulation covers only the `storage.objects` policies, not the Storage API |
| Full login flow and dashboard click-through after the changes | NOT TESTED | Requires credentials and would hit production Auth; do it on preview + staging |
| DAST (OWASP ZAP) | NOT TESTED | No staging target |
| CSP violations in real browsing | NOT TESTED | Report-Only header deployed for that purpose |
| Vercel settings (Deployment Protection, preview env vars) | NOT TESTED | No dashboard access |

## 4. Remaining risks

Until steps 1–5 of the rollout in [SECURITY_REMEDIATION.md](SECURITY_REMEDIATION.md#5-rollout-order-required) are done, **KZN-02 remains the dominant risk**. The code changes do not protect data that the browser can query directly. Passing scans do not mean the application is secure.
