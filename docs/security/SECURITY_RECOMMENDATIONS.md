# Security Recommendations

## 1. Do now (needs your action or approval)

| # | Action | Where | Impact on users |
|---|---|---|---|
| 1 | **Disable public sign-ups** | Supabase → Authentication → Sign In / Providers | None: admins are created through `/api/users` |
| 2 | Run `supabase/audit/01_inspect_current_security.sql`, save the output, and review queries 3, 6, 7 and 8 (permissive policies, the signup trigger's default role, self-registered accounts) | Supabase SQL editor (read-only) | None |
| 3 | Delete or neutralise any self-registered account found by query 8 | Dashboard → Users | None for legitimate admins |
| 4 | Deploy this branch to Preview, test login and every dashboard page, then deploy to production | Vercel | See "Behaviour changes" in the remediation doc |
| 5 | Apply `supabase/migrations/20261210000000_security_hardening.sql` on a Supabase branch or staging project, test, then production | Supabase | Admin/public features unchanged if the test passes |
| 6 | Set `LOGIN_GUARD_SECRET` (32+ random bytes) in Vercel so the guard no longer reuses the service-role key | Vercel env | None |
| 7 | Check that **Preview** environment variables do not hold the production `SUPABASE_SERVICE_ROLE_KEY`; enable Vercel Deployment Protection for previews | Vercel | Previews then need login |

## 2. Next improvements

* **CAPTCHA on public writes and login** (KZN-09, KZN-10). Enable Supabase Auth CAPTCHA (Cloudflare Turnstile or hCaptcha) for sign-in. Moving the aspiration and DAD submissions into Route Handlers with Turnstile verification and a shared rate limiter would let you drop the anon INSERT policies entirely.
* **Shared rate-limit store** for `/api/auth/login`: the in-memory store is per Vercel instance. Use Vercel's WAF rate limiting or a KV-backed limiter.
* **MFA (TOTP) for superadmins.** Supabase Auth supports it; require `aal2` for `/api/users` and the superadmin pages.
* **Implement `PATCH /api/users/status`** (KZN-14) with `auth.admin.updateUserById(id, { ban_duration })` plus `profiles.is_active`, and make `private.dashboard_role()` return null for inactive profiles.
* **Trigger-based audit logs** (KZN-15). An `AFTER INSERT/UPDATE/DELETE` trigger that records `auth.uid()` cannot be forged by the client. You could then revoke the `system_logs` INSERT policy.
* **Orphaned uploads:** a scheduled job, such as a Supabase cron function, that deletes `dad_photos` and `dad_payments` objects with no `dad_registrations` row older than 24 h.
* **Enforce the CSP** after a week of Report-Only with no legitimate violations. Later, consider nonces as described in the [Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy) to remove `'unsafe-inline'` for scripts (this forces dynamic rendering).
* **Migrate to the new Supabase API keys** (publishable / secret). They can be rotated without downtime, and the legacy JWT keys can then be disabled. Rotate the service-role key afterwards as good hygiene. No leak was found, so this is not an emergency.
* **Server-side data layer for the dashboard:** move admin writes from browser calls into Route Handlers or Server Actions that re-check the role, following the Data Access Layer pattern in the Next.js data-security guide. RLS stays as the backstop.
* **Data minimisation:** set a retention period for `dad_registrations` and payment proofs, which hold Indonesian PII under UU PDP No. 27/2022, and delete them once the event's verification is done.

## 3. Production security checklist

- [ ] Public sign-up disabled
- [ ] RLS enabled on every `public` table (audit query 1); no `using (true)` write policies (query 3)
- [ ] `dad_payments` bucket private; MIME and size limits on anonymous buckets
- [ ] Only `admin`/`superadmin` roles exist in `profiles`; no unexpected accounts
- [ ] `SUPABASE_SERVICE_ROLE_KEY` only in the Production (and, if needed, a separate staging) environment, never `NEXT_PUBLIC_`
- [ ] `LOGIN_GUARD_SECRET` set
- [ ] Vercel Deployment Protection on previews
- [ ] `npm audit` clean, Next.js on the latest patch
- [ ] CSP moved from Report-Only to enforced
- [ ] Supabase Auth: leaked-password protection and a minimum password length ≥ 8 (Authentication → Policies)
- [ ] Supabase Security Advisor (Dashboard → Advisors) shows no errors

## 4. Maintenance plan

| Cadence | Task |
|---|---|
| Weekly | `npm audit`; read GitHub advisories for `next`, `@supabase/*` |
| Each release | `npx tsc --noEmit`, `npm run build`, `bash supabase/tests/rls/run.sh` (extend the matrix whenever you add a table or bucket) |
| Monthly | gitleaks + Semgrep (commands in the test report); review `auth.users` for unexpected accounts; Supabase Security Advisor |
| Quarterly | Review the role list and remove departed pengurus; rotate admin passwords; check the Vercel env var scopes |
| Every new table | Enable RLS in the same migration, add policies and extend `20_access_matrix.sql`. Never create a policy that only checks `authenticated` |

A GitHub Actions workflow running `npm audit --audit-level=high`, gitleaks and the RLS harness on every PR would automate most of the above.
