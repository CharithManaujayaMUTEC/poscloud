# PosCloud - subscription POS (SaaS)

A multi-tenant version of SpicePOS: a marketing / pricing website, self-service sign-up and payment, the full offline-first POS for every subscribing business, and a **platform admin dashboard** where everything is configurable (no environment variables except the database URL).

| URL | What |
|---|---|
| `/` | Marketing site: hero, stats, pricing, features, FAQ, contact |
| `/signup`, `/checkout/:token` | Choose a plan, create a workspace, pay (PayHere card or bank transfer) |
| `/app/` | The POS (installable PWA, works offline). Sign in with workspace code + username + password |
| `/admin` | Platform admin dashboard (first visit shows a setup wizard) |

## What the platform admin can do (`/admin`)

- **Dashboard** - MRR, revenue, business counts, revenue chart, expiring subscriptions, bank transfers waiting for review.
- **Businesses** - search/filter, edit details, plan, status and end date, extend access, suspend/re-activate, reset the owner password, *open the POS as the owner* (support), add a business by hand, create invoices, delete a business with all its data.
- **Plans & pricing** - create/edit/hide plans: monthly & yearly price, free trial days, limits (branches / users / products), feature switches (finance, sales analytics, shifts, activity log, custom roles), pricing-card bullets, "Most popular". Limits and features apply to existing businesses immediately.
- **Payments** - all invoices; approve / reject bank-transfer slips, mark paid manually.
- **Settings** (all stored in the database):
  - *General & branding*: name, tagline, colours, logo, contacts, currency, public URL, open/close sign-ups, terms & privacy.
  - *Payments*: PayHere (merchant ID, secret, sandbox/live) and bank transfer details/instructions.
  - *Email (SMTP)*: host, port, credentials, from; test button and delivery log.
  - *Notifications*: per event (new sign-up, payment received, bank slip, rejection, activation, expiring, expired, contact message) choose bell / email admins / email customer and edit the subject and body templates; renewal-reminder days.
  - *Billing rules*: tax %, invoice prefix, grace days, whether trials need no payment.
  - *Website content*: hero, trust strip, stats, features, steps, testimonials, FAQ, CTA, footer, SEO.
- **Messages** (contact form inbox), **Admin users** (owner / staff), **Activity** log.

## How a customer flows

1. Visitor picks a plan on the site -> `/signup` (business name, workspace code, owner details, password).
2. Free plan or a plan with trial days -> the workspace is created at once. Otherwise an invoice is created and they pay by card (PayHere) or bank transfer.
3. Card payments are confirmed only by PayHere's **signed server notification** (`md5sig` verified, amount and currency checked). Bank transfers wait for admin approval.
4. On payment the workspace is provisioned (its own tables, an Administrator role, the `owner` user, a first branch), the subscription period starts and emails are sent per your notification settings.
5. Inside the POS the owner has a **Subscription** page (usage vs limits, renew, change plan, invoices). When a subscription ends there is a grace period (banner), then the POS locks to the Subscription page until renewed. Daily reminders go out via `/api/cron/daily` (Vercel cron is preconfigured in `vercel.json`; it also runs whenever the admin dashboard is opened).

## Architecture

- **One database, one set of tables per business.** Each business gets tables prefixed `t_<8 hex>_` (`t_ab12cd34_orders`...). All POS code still writes plain SQL (`SELECT ... FROM orders`); `api/_lib/db.js` rewrites table names to the current business's prefix inside `runInTenant()`, so a request can only ever touch its own tenant's tables. Platform tables (`tenants`, `plans`, `invoices`, `app_settings`, `admins`, ...) are accessed through `rawQuery`. This keeps every existing POS feature intact and makes exporting or deleting a business trivial. (For thousands of tenants a shared-schema `tenant_id` design would use fewer tables; this approach is ideal for tens to a few hundred.)
- Login tokens carry the tenant id; every request re-checks the subscription state and the plan's feature flags (a feature switched off in the plan removes the matching permissions for everyone in that business, both in the API and the UI).
- The token-signing secret is generated once and stored in the database. **`DATABASE_URL` is the only env var** (plus `DB_SSL_CA` / `DB_SSL_INSECURE` for hosted TLS databases).
- POS = everything from SpicePOS (offline sync, batches/expiry, hold/returns/add-ons, shifts & drawer, sales analytics, finance, recurring costs, roles, activity log, barcode labels), now under `/app` with a separate local IndexedDB per business.

## Run locally

```bash
npm install
cp .env.example .env          # DATABASE_URL=mysql://root:password@localhost:3306/poscloud  (MySQL 8.0.16+)
npm run dev                   # site/POS/admin on :5173, API on :3001
```
Open http://localhost:5173/admin and complete the setup wizard, then configure payments/email/plans in **Settings**.
Table migrations run automatically (`npm run db:migrate` also upgrades every existing business).

## Deploy (Vercel)

1. Create a hosted MySQL 8 / TiDB database and set `DATABASE_URL` (and `DB_SSL_CA` or `DB_SSL_INSECURE=true`) in the Vercel project.
2. Deploy. `vercel-build` migrates the schema and builds.
3. Visit `https://your-domain/admin`, create the platform owner, then fill in Settings: public URL, PayHere keys (set the Notify URL shown on that tab in your PayHere account; it must be public HTTPS), SMTP, plans.

Security notes: payment/SMTP secrets are stored in the database and returned to the browser masked; only platform *owners* can read/change settings. Sign-in is rate-limited only by bcrypt cost - put Cloudflare/Vercel firewall rules in front for production.
