# Invendis Employee Portal

Internal employee portal: profile, holidays, leave balances, apply leave, multi-step approvals (RM → HOD → HR), HR administration.

| Layer    | Tech                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| UI       | React 19, Vite, Tailwind CSS 4, React Router, TanStack Query, React Hook Form + Zod         |
| API      | Hono on Cloudflare Pages Functions (`apps/web/functions/api` → `apps/api`)                  |
| Database | Cloudflare D1 (SQLite), plain SQL migrations + views in `db/`                               |
| Files    | Cloudflare R2 (profile photos, uploads)                                                     |
| Sign-in  | Microsoft Entra ID (MSAL.js + `jose`) **or** work email + password (PBKDF2, session cookie) |
| Email    | Microsoft Graph `sendMail`, via the `email_outbox` table and the `apps/jobs` cron worker    |
| CI/CD    | GitHub Actions → Cloudflare (`.github/workflows`)                                           |

## Repository layout

```
apps/web/            React app + Pages Functions entry (functions/api/[[route]].ts) + wrangler.toml
apps/api/            Hono API: middleware → routes → services → repos (SQL)
apps/jobs/           Cron worker: sends queued emails, approval reminders
packages/shared/     Roles, permissions, menu, Zod schemas, API types (used by web and API)
packages/leave-rules/  Pure leave logic + tests: day count, sandwich rule, half days, proration, PL accrual, year-end, approval route
db/migrations/       0001 schema + views, 0002 password sign-in, 0003 job_runs (run-once jobs)
db/seed.sql          Local data: 2026 holidays, CL/PL/ML/MAT policies, 4 demo users
```

## Run locally

Prerequisites: Node 22, pnpm 10 (`corepack enable`), VS Code (accept the recommended extensions).

```bash
pnpm install
pnpm db:reset:local                     # create local D1, run migrations, load seed
cp apps/web/.env.example apps/web/.env.local
pnpm dev                                # UI http://localhost:5173, API http://localhost:8788
```

Locally there is no Microsoft sign-in: `VITE_DEV_USER` in `apps/web/.env.local` picks the seeded user you act as. To try the real sign-in page instead, set `VITE_DEV_USER=` (empty) and sign in with any demo email below and the password `Portal@2026`.

| Email                       | What you see                                       |
| --------------------------- | -------------------------------------------------- |
| `ananth.r@invendis.com`     | Employee                                           |
| `manager.demo@invendis.com` | Employee + approvals (reporting manager of Ananth) |
| `hod.demo@invendis.com`     | Manager + HOD step + Management role               |
| `hr.demo@invendis.com`      | HR + Admin                                         |

Change the value and restart `pnpm dev` to switch users.

> **First run / "Something went wrong" on every page:** the local database has no tables yet. Stop `pnpm dev`, run `pnpm db:reset:local`, start again. (Locally the API includes the real error in `details`, e.g. `no such table: employees`.) All scripts work in PowerShell, cmd and bash. The API accepts the `X-Dev-User` header only when `ENVIRONMENT = "local"`.

Other commands: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm --filter @portal/jobs dev` (then open `http://localhost:8787/__scheduled` to trigger the cron).

## Sign-in

The sign-in page offers two options. Both end up as the same signed-in employee, roles and permissions.

| Option               | How it works                                                                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Microsoft**        | MSAL.js redirect to Entra ID; the API verifies the access token (`Authorization: Bearer`). Disabled until `VITE_ENTRA_*` hold real IDs.                                                                                |
| **Email + password** | `POST /api/auth/login` checks a PBKDF2-SHA256 hash (`employee_credentials`) and sets an HttpOnly, `SameSite=Strict` cookie (12 h). Only the SHA-256 of the session token is stored (`sessions`), so it can be revoked. |

- **Getting a password:** nobody types a password for someone else. The employee clicks _Forgot password_ (or HR uses _Send password link_), which emails a one-time link: 72 h for a first-time setup, 1 h for a reset. Locally the link is shown on screen because emails aren't sent.
- **Protection:** 5 wrong passwords lock the account for 15 minutes. Errors never reveal whether an email exists. Resetting a password signs out every device; changing it signs out every other device.
- **Exited employees** can't sign in by either method, and their sessions stop working immediately.
- **Profile → Sign-in & security:** change your password, or (if you signed in with Microsoft) set one.

## How the UI, API and database talk to each other

```
Browser (React, :5173)
  │  hooks.ts (TanStack Query) → client.ts api()  adds  Authorization: Bearer <Entra token>
  │                                              or relies on the session cookie (email + password)
  │                                              (local: X-Dev-User: <email> instead)
  ▼  fetch('/api/...')   — Vite proxies /api → :8788 locally; same origin in production
Cloudflare Pages Function  apps/web/functions/api/[[route]].ts  → Hono app (apps/api)
  │  middleware/auth.ts  Entra token or session cookie → active employee by email → roles (v_employee_roles)
  │  routes/*            permit('<permission>') + validate(zod schema from @portal/shared)
  │  services/*          business rules (@portal/leave-rules: day count, policy checks, approval route)
  │  repos/*             plain SQL with bound parameters; multi-statement writes use DB.batch() (atomic)
  ▼
D1 (SQLite)  tables + views (v_leave_balance, v_approval_queue, v_team_calendar, v_employee_roles)
  │  writes also insert into email_outbox and audit_log in the same batch
  ▼
apps/jobs (cron worker, same D1)  every 5 min sends email_outbox via Microsoft Graph; daily reminders
```

- **One source of truth for shapes:** request schemas (Zod) and response types live in `packages/shared`. The browser validates with the same schema the API uses, so form errors and API errors match.
- **Error shape:** every API error is `{ "error": "<message for the user>", "details"?: [...] }`. `details` holds per-field validation messages or leave-policy issues; the UI's `ErrorText` shows both.
- **Example: apply leave.** `POST /api/leave/preview` (live, as dates change) returns day count, balance after, approval route and policy issues. `POST /api/leave/requests` re-runs the same checks, then in one batch inserts the request, its `request_steps`, the approver email and an audit row.

### API reference

| Method & path                                           | Permission        | Purpose                                                   |
| ------------------------------------------------------- | ----------------- | --------------------------------------------------------- |
| `GET /api/health`                                       | none              | Liveness check                                            |
| `GET /api/me` · `PATCH /api/me`                         | signed in         | Profile, roles, menu · update own contact details         |
| `GET /api/leave/types`                                  | signed in         | Leave types the user is eligible for                      |
| `GET /api/leave/balances?year=`                         | signed in         | Balances from `v_leave_balance`                           |
| `GET /api/leave/requests?year=`                         | signed in         | Own requests with approval steps                          |
| `POST /api/leave/preview`                               | signed in         | Day count, balance after, route, policy issues (no write) |
| `POST /api/leave/requests`                              | signed in         | Submit a request                                          |
| `POST /api/leave/requests/:id/withdraw`                 | owner             | Withdraw pending / cancel approved-but-not-started        |
| `GET /api/approvals?scope=mine\|all`                    | `approvals:act`   | Approval queue (`all` = HR only)                          |
| `POST /api/approvals/:stepId`                           | `approvals:act`   | Approve / reject (HR override needs `overrideReason`)     |
| `GET /api/calendar?month=YYYY-MM`                       | `calendar:team`   | Team leave in a month                                     |
| `GET /api/holidays?year=`                               | signed in         | Holidays, flagged if they apply to the user's location    |
| `GET /api/hr/lookups`                                   | `employees:read`  | Departments and locations                                 |
| `GET /api/hr/employees?search=`                         | `employees:read`  | Employee directory                                        |
| `PUT /api/hr/employees/:id`                             | `employees:write` | Create/update an employee (roles need `roles:assign`)     |
| `POST /api/hr/holidays` · `DELETE /api/hr/holidays/:id` | `holidays:write`  | Manage holidays                                           |

Try it locally: `curl -H "x-dev-user: ananth.r@invendis.com" http://localhost:8788/api/leave/balances`

## How roles work

- **Employee**: every active employee.
- **Manager**: automatic for anyone who is someone's `manager_id` or `hod_id` (view `v_employee_roles`).
- **HR / Admin / Management**: rows in `employee_roles`, assigned by an Admin.

`GET /api/me` returns roles and the menu (`navFor` in `packages/shared/src/roles.ts`). Every API route checks the same `PERMISSIONS` map with `permit(...)`, so hiding a menu item is never the only protection.

## Approval flow

Each leave type has an `approval_route` (e.g. PL = `RM,HOD,HR`). On submit the route is copied into `request_steps` (missing or duplicate approvers are skipped). Each approval moves the request to the next step and queues an email. The final approval writes a `debit` to `leave_ledger`. HR can act at any step with a required override reason, saved on the step and in `audit_log`.

Balances come from the ledger (`v_leave_balance`): available = credits + carry-forward + adjustments − debits − pending.

## One-time cloud setup

1. **Cloudflare** (free plan)

   ```bash
   cd apps/web
   pnpm exec wrangler login
   pnpm exec wrangler d1 create portal-db            # copy database_id into apps/web/wrangler.toml and apps/jobs/wrangler.toml
   pnpm exec wrangler d1 create portal-db-staging    # for preview deployments
   pnpm exec wrangler r2 bucket create portal-files
   pnpm exec wrangler r2 bucket create portal-backups
   pnpm exec wrangler pages project create invendis-portal --production-branch main
   ```

   In the Pages project, add the custom domain `employee.invendis.co.in` (if `invendis.co.in` DNS is elsewhere, add a CNAME `employee` → `invendis-portal.pages.dev` there).

2. **Entra ID app registration** (Azure portal → App registrations → New)
   - Single tenant. Platform: _Single-page application_, redirect URIs `https://employee.invendis.co.in` and `http://localhost:5173`.
   - _Expose an API_: Application ID URI `api://<client-id>`, add scope `access_as_user`.
   - _Manifest_: set `accessTokenAcceptedVersion` (or `requestedAccessTokenVersion`) to `2`.
   - _Token configuration_: add optional claim `email` to the access token.
   - Put the tenant and client IDs in both `wrangler.toml` files (`ENTRA_*`) and the GitHub repo variables below.

3. **Email (Graph)**: a second app registration (or the same) with _application_ permission `Mail.Send`, admin consent, and an Exchange application access policy limiting it to the HR mailbox. Then:

   ```bash
   cd apps/jobs
   pnpm exec wrangler secret put GRAPH_CLIENT_ID
   pnpm exec wrangler secret put GRAPH_CLIENT_SECRET
   pnpm exec wrangler secret put MAIL_SENDER    # e.g. hr-communication@invendis.com
   ```

4. **GitHub**: repo secrets `CLOUDFLARE_API_TOKEN` (permissions: Pages, Workers, D1, R2 edit) and `CLOUDFLARE_ACCOUNT_ID`. Repo variables `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`.

5. Load real data: run the migrations remotely (`pnpm db:migrate:remote`), then import employees, holidays and opening balances (HR import screen is a TODO; until then use `wrangler d1 execute --remote --file`).

6. **Turn on deployment**: add the repo variable `DEPLOY_ENABLED` = `true`. Until then the Deploy and Nightly backup workflows are skipped (CI still runs on every push and PR).

Every push to `main` then runs CI, applies migrations, and deploys (live in ~1–2 minutes). Backups run nightly to R2.

## What HR and Admin can do

| Screen                      | What it does                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **HR → Employees**          | Add/edit in a side drawer (reporting lines, status, weekly off, roles for admins), send a password setup link, Excel import and export |
| **HR → Holiday calendar**   | Add/edit/delete holidays for all or some locations, import a year from Excel                                                           |
| **HR → Leave balances**     | Balance grid per employee and leave type, full ledger history, ± adjustments with a reason, import opening balances, export            |
| **My team → Team calendar** | Month grid of the team's leave (half days, pending vs approved, weekly offs, holidays); HR can switch to everyone                      |
| **Admin → Year-end**        | Preview and run the year close: CL lapses and is re-credited, PL carries forward (cap 45) and earns 1.5 per 20 days worked. Runs once  |

Automatic: pro-rata CL when someone is confirmed (or added as permanent); ML credited monthly to women with unused days lapsing (jobs worker, idempotent through `job_runs`).

**Imports** are all-or-nothing: the file is checked first (row-by-row errors), and nothing is saved unless every row is valid. Exported employee files can be edited and re-imported. Headers are matched loosely (`DOJ`, `Emp Code`, `RM Code`…) and dates can be `2026-04-13`, `13-04-2026`, `13/04/2026` or `13-Apr-2026`.

## Tests

```bash
pnpm test           # everything
pnpm --filter @portal/api test     # API integration tests only
```

- `packages/leave-rules`: day counting, sandwich rule, proration, PL accrual, year-end, working days.
- `packages/shared`: form/API schemas and spreadsheet parsing (dates, weekly offs, header aliases).
- `apps/api/test`: integration tests that run inside the Workers runtime (`@cloudflare/vitest-plugin`) against a real D1 with `db/migrations` + `db/seed.sql`: sign-in, approvals, permissions, HR rules, imports, year-end. They don't depend on today's date.

## Next to build

- Reports (leave taken by department/type/month, absenteeism) and Admin → Settings (proration, reminders, HR mailbox).
- Apply on behalf (HR/Management; the `MGMT` approval step is already supported by the route builder).
- Profile photo upload to R2 (the `FILES` binding and `photo_key` column exist).
- Reminder emails: count working days only (see TODO in `apps/jobs`).

## Policy questions to confirm with HR

- The current portal counts 25–28 Dec as 4 days, including the holiday the leave _starts_ on. This codebase only sandwiches holidays _between_ two leave days and blocks requests that start or end on a holiday. Confirm which rule HR wants.
- Approval route per leave type (`approval_route` in `leave_types`), and who approves when an HOD isn't set.
