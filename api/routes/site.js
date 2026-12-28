import bcrypt from 'bcryptjs'
import { createHash } from 'node:crypto'
import { verifyGoogle } from '../_lib/google.js'
import { rawQuery, runInTenant, ensureTenantSchema, query, uid } from '../_lib/db.js'
import { HttpError, loadUser, signToken } from '../_lib/auth.js'
import { route, need, nullable, isEmail, log } from '../_lib/router.js'
import { getSettings, maskSecrets, activePromo } from '../_lib/settings.js'
import { notify, publicBase } from '../_lib/mailer.js'
import {
  planOut, isFreePlan, createTenant, createInvoice, settleInvoice, activateWithoutPayment, getTenant, subscriptionState, fmtMoney, forgetTenant,
} from '../_lib/billing.js'
import { payhereForm, verifyPayhereNotify } from '../_lib/payments.js'
import { clientIp } from '../_lib/audit.js'

const RESERVED = new Set(['admin', 'app', 'api', 'www', 'login', 'signup', 'checkout', 'pricing', 'support', 'help', 'static', 'assets', 'demo', 'test'])
const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,29}$/

async function activePlans() {
  const { rows } = await rawQuery('SELECT * FROM plans WHERE active = 1 ORDER BY sort_order, price_monthly')
  return rows.map(planOut)
}

// ---------- public marketing site ----------
route('GET', 'site/config', { public: true }, async () => {
  const s = await getSettings()
  const g = s.general
  return {
    general: {
      siteName: g.siteName, tagline: g.tagline, primaryColor: g.primaryColor, darkColor: g.darkColor, logo: g.logo,
      supportEmail: g.supportEmail, supportPhone: g.supportPhone, address: g.address, whatsapp: g.whatsapp,
      currency: g.currency, currencySymbol: g.currencySymbol, signupOpen: g.signupOpen,
      termsText: g.termsText, privacyText: g.privacyText, purchaseNotice: g.purchaseNotice,
      metaPixelId: /^\d{5,20}$/.test(String(g.metaPixelId || '').trim()) ? String(g.metaPixelId).trim() : '',
    },
    billing: { taxPercent: s.billing.taxPercent, taxLabel: s.billing.taxLabel, promo: activePromo(s) },
    payments: { payhere: !!(s.payments.payhere.enabled && s.payments.payhere.merchantId && s.payments.payhere.merchantSecret), bank: !!s.payments.bank.enabled },
    google: { enabled: !!(s.google.enabled && s.google.clientId), clientId: s.google.enabled ? s.google.clientId : '' },
    site: s.site,
    plans: await activePlans(),
  }
})

route('GET', 'site/slug-check', { public: true }, async ({ query: q }) => {
  const slug = String(q.slug || '').toLowerCase()
  if (!SLUG_RE.test(slug)) return { available: false, reason: 'Use 3-30 letters, numbers or dashes' }
  if (RESERVED.has(slug)) return { available: false, reason: 'That name is reserved' }
  const r = await rawQuery('SELECT 1 FROM tenants WHERE slug = $1', [slug])
  return { available: !r.rows.length, reason: r.rows.length ? 'Already taken' : '' }
})

route('POST', 'site/signup', { public: true }, async ({ body, req }) => {
  const s = await getSettings()
  if (!s.general.signupOpen) throw new HttpError(403, 'Sign-ups are currently closed')
  if (body.agree !== true) throw new HttpError(400, 'Please accept the terms and privacy policy to continue')
  const slug = need(body.workspace, 'Workspace code is required').toLowerCase()
  if (!SLUG_RE.test(slug) || RESERVED.has(slug)) throw new HttpError(400, 'Workspace code must be 3-30 letters, numbers or dashes and not reserved')
  const email = need(body.email, 'Email is required').toLowerCase()
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address')
  const password = need(body.password, 'Password is required')
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  const cycle = body.cycle === 'yearly' ? 'yearly' : 'monthly'
  const plan = (await rawQuery('SELECT * FROM plans WHERE id = $1 AND active = 1', [need(body.planId, 'Choose a plan')])).rows[0]
  if (!plan) throw new HttpError(400, 'That plan is not available')
  if (await rawQuery('SELECT 1 FROM tenants WHERE slug = $1', [slug]).then((r) => r.rows.length)) throw new HttpError(409, 'That workspace code is already taken')
  const t = await createTenant({
    businessName: need(body.businessName, 'Business name is required'), ownerName: need(body.ownerName, 'Your name is required'),
    email, phone: nullable(body.phone), slug, password, planId: plan.id, cycle,
  })
  // Proof of acceptance: who, when, from where, and exactly which terms and notice they saw.
  await rawQuery(
    `INSERT INTO terms_acceptances (id, tenant_id, business, name, email, ip, user_agent, terms_hash, notice) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [uid(), t.id, t.business_name, t.owner_name, t.owner_email, clientIp(req), String(req.headers['user-agent'] || '').slice(0, 300),
      createHash('sha256').update(String(s.general.termsText || '') + '\n--\n' + String(s.general.privacyText || '')).digest('hex'), s.general.purchaseNotice || null])
  const base = await publicBase(req)
  const vars = {
    ownerName: t.owner_name, businessName: t.business_name, workspace: slug, planName: plan.name, cycle,
    loginUrl: `${base}/app/`,
  }
  const free = isFreePlan(plan)
  const trial = !free && plan.trial_days > 0 && s.billing.allowTrialWithoutPayment
  if (free || trial) {
    await activateWithoutPayment(t, plan, cycle, req)
    await notify('signup', { ...vars, total: fmtMoney(s, 0), payUrl: `${base}/app/` }, { customerEmail: null, req, link: `/admin/businesses/${t.id}` })
    return { activated: true, workspace: slug, trial: trial ? plan.trial_days : 0 }
  }
  const inv = await createInvoice({ tenant: t, plan: planOut(plan), cycle, promo: true })
  await notify('signup', { ...vars, total: fmtMoney(s, inv.total), payUrl: `${base}/checkout/${inv.pay_token}` }, { customerEmail: t.owner_email, req, link: `/admin/businesses/${t.id}` })
  return { activated: false, token: inv.pay_token }
})

// ---------- checkout ----------
async function invoiceByToken(token) {
  const inv = (await rawQuery('SELECT * FROM invoices WHERE pay_token = $1', [token])).rows[0]
  if (!inv) throw new HttpError(404, 'Invoice not found')
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [inv.tenant_id])).rows[0]
  return { inv, t }
}
const invoiceOut = (inv, t) => ({
  id: inv.id, number: inv.number, description: inv.description, plan_name: inv.plan_name, cycle: inv.cycle,
  amount: inv.amount, tax: inv.tax, total: inv.total, currency: inv.currency, status: inv.status, method: inv.method,
  reject_reason: inv.reject_reason, paid_at: inv.paid_at, period_end: inv.period_end, business: t.business_name, workspace: t.slug, created_at: inv.created_at,
})

route('GET', 'site/invoice/:token', { public: true }, async ({ params }) => {
  const { inv, t } = await invoiceByToken(params.token)
  const s = await getSettings()
  const b = s.payments.bank
  return {
    invoice: invoiceOut(inv, t),
    methods: {
      payhere: !!(s.payments.payhere.enabled && s.payments.payhere.merchantId && s.payments.payhere.merchantSecret),
      bank: b.enabled ? { bankName: b.bankName, accountName: b.accountName, accountNumber: b.accountNumber, branch: b.branch, instructions: b.instructions } : null,
    },
    general: { siteName: s.general.siteName, primaryColor: s.general.primaryColor, currencySymbol: s.general.currencySymbol, supportEmail: s.general.supportEmail, purchaseNotice: s.general.purchaseNotice, termsText: s.general.termsText },
  }
})

route('POST', 'site/invoice/:token/payhere', { public: true }, async ({ params, req }) => {
  const { inv, t } = await invoiceByToken(params.token)
  if (inv.status === 'paid') throw new HttpError(409, 'This invoice is already paid')
  const s = await getSettings()
  const cfg = s.payments.payhere
  if (!cfg.enabled || !cfg.merchantId || !cfg.merchantSecret) throw new HttpError(400, 'Online card payment is not available')
  await rawQuery("UPDATE invoices SET method = 'payhere' WHERE id = $1 AND status <> 'paid'", [inv.id])
  return payhereForm({ cfg, invoice: inv, tenant: t, baseUrl: await publicBase(req) })
})

route('POST', 'site/invoice/:token/bank', { public: true }, async ({ params, body, req }) => {
  const { inv, t } = await invoiceByToken(params.token)
  if (inv.status === 'paid') throw new HttpError(409, 'This invoice is already paid')
  const s = await getSettings()
  if (!s.payments.bank.enabled) throw new HttpError(400, 'Bank transfer is not available')
  const slip = nullable(body.slip)
  if (slip && (slip.length > 1500000 || !/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(slip))) throw new HttpError(400, 'Upload a JPG/PNG/PDF slip under about 1 MB')
  await rawQuery("UPDATE invoices SET status='awaiting_review', method='bank', bank_note=$2, bank_slip=$3, reject_reason=NULL WHERE id=$1",
    [inv.id, nullable(body.note)?.slice(0, 500) || null, slip])
  await notify('bank_slip', { businessName: t.business_name, total: fmtMoney(s, inv.total), invoiceNumber: inv.number, ownerName: t.owner_name }, { req, link: `/admin/invoices?open=${inv.id}` })
  return { ok: true }
})

route('GET', 'site/invoice/:token/status', { public: true }, async ({ params }) => {
  const { inv } = await invoiceByToken(params.token)
  return { status: inv.status }
})

// PayHere server-to-server notification (form-encoded). Only a correctly signed message can mark an invoice as paid.
route('POST', 'site/payhere/notify', { public: true }, async ({ body, req }) => {
  const s = await getSettings()
  if (!verifyPayhereNotify(s.payments.payhere, body)) throw new HttpError(400, 'Invalid signature')
  const inv = (await rawQuery('SELECT * FROM invoices WHERE id = $1', [String(body.order_id)])).rows[0]
  if (!inv) throw new HttpError(404, 'Unknown order')
  if (Number(body.status_code) === 2) {
    if (Math.abs(Number(body.payhere_amount) - Number(inv.total)) > 0.01 || body.payhere_currency !== inv.currency) throw new HttpError(400, 'Amount mismatch')
    await settleInvoice(inv.id, { method: 'payhere', ref: String(body.payment_id || ''), req })
  } else if (Number(body.status_code) < 0 && inv.status === 'pending') {
    await rawQuery("UPDATE invoices SET status='failed' WHERE id=$1 AND status='pending'", [inv.id])
  }
  return { ok: true }
})

// ---------- first-party analytics (called by the public site; failures are silent) ----------
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|facebot|preview|headless|lighthouse|pingdom|monitor|curl|wget|python-requests/i
const EVENT_TYPES = new Set(['pageview', 'click', 'scroll', 'time', 'signup', 'checkout', 'payment_info', 'purchase'])
const clip = (v, n) => { const s = String(v ?? '').trim().slice(0, n); return s || null }
route('POST', 'site/collect', { public: true }, async ({ body, req }) => {
  const ua = String(req.headers['user-agent'] || '')
  if (!body || BOT_RE.test(ua) || !EVENT_TYPES.has(body.type)) return { ok: true }
  const vid = clip(body.vid, 40), sid = clip(body.sid, 40)
  if (!vid || !sid) return { ok: true }
  const device = /ipad|tablet/i.test(ua) ? 'tablet' : /mobi|android|iphone/i.test(ua) ? 'mobile' : 'desktop'
  const country = clip(req.headers['x-vercel-ip-country'], 2)
  const value = Number.isFinite(Number(body.value)) ? Number(body.value) : null
  await rawQuery(
    `INSERT INTO site_events (vid, sid, type, path, label, value, ref_host, utm_source, utm_medium, utm_campaign, utm_content, fbclid, device, country)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [vid, sid, body.type, clip(body.path, 120), clip(body.label, 120), value, clip(body.ref, 120)?.toLowerCase() || null,
     clip(body.us, 80)?.toLowerCase() || null, clip(body.um, 80)?.toLowerCase() || null, clip(body.uc, 120), clip(body.ut, 120), body.fb ? 1 : 0, device, country?.toUpperCase() || null])
  return { ok: true }
})

route('POST', 'site/contact', { public: true }, async ({ body, req }) => {
  const name = need(body.name, 'Name is required').slice(0, 150)
  const phone = nullable(body.phone)?.slice(0, 40) || ''
  // a landing-page lead may leave only a phone number; the contact form still needs an email
  const email = phone && !body.email ? '' : need(body.email, 'Email is required')
  if (email && !isEmail(email)) throw new HttpError(400, 'Enter a valid email address')
  if (!email && phone.replace(/\D/g, '').length < 9) throw new HttpError(400, 'Enter a valid phone number')
  const message = need(body.message, 'Message is required').slice(0, 2000)
  await rawQuery('INSERT INTO contact_messages (id, name, email, phone, message) VALUES ($1,$2,$3,$4,$5)', [uid(), name, email, phone || null, message])
  await notify('contact', { name, email, phone, message }, { req, link: '/admin/messages' })
  return { ok: true }
})

// ---------- business sign-in (workspace code + username + password) ----------
route('POST', 'auth/login', { public: true }, async ({ body, req }) => {
  const slug = need(body.workspace, 'Workspace code is required').toLowerCase()
  const username = need(body.username, 'Username is required').toLowerCase()
  const password = need(body.password, 'Password is required')
  const t = (await rawQuery('SELECT * FROM tenants WHERE slug = $1', [slug])).rows[0]
  if (!t || !t.provisioned) throw new HttpError(401, 'Wrong workspace, username or password')
  const entry = await getTenant(t.id)
  const sub = await subscriptionState(entry.t, entry.plan)
  if (sub.state === 'suspended') throw new HttpError(403, sub.message)
  return runInTenant(t.prefix, async () => {
    await ensureTenantSchema(t.prefix)
    const { rows } = await query('SELECT id, password_hash, active FROM users WHERE username = $1', [username])
    const u = rows[0]
    const ip = clientIp(req)
    if (!u || !(await bcrypt.compare(password, u.password_hash))) {
      await log({ ip }, { action: 'auth.login_failed', summary: `Failed sign-in attempt for "${username}"`, details: { username } })
      throw new HttpError(401, 'Wrong workspace, username or password')
    }
    if (!u.active) throw new HttpError(403, 'This account is disabled')
    await query('UPDATE users SET last_login = now() WHERE id = $1', [u.id])
    const me = await loadUser(u.id, entry.plan)
    await log({ ...me, ip }, { action: 'auth.login', entity: 'user', entityId: u.id, branchId: me.branchId, summary: `${me.fullName} signed in` })
    await rawQuery('UPDATE tenants SET last_login_at = NOW(3) WHERE id = $1', [t.id])
    return { token: await signToken(u.id, t.id), user: { ...me, tenantId: t.id }, subscription: sub, business: { name: t.business_name, workspace: t.slug } }
  })
})

route('POST', 'site/google/profile', { public: true }, async ({ body }) => {
  const g = await verifyGoogle(body.credential)
  return { email: g.email, name: g.name }
})

// Business owners can sign in with the Google account whose email they registered with.
route('POST', 'auth/google', { public: true }, async ({ body, req }) => {
  const g = await verifyGoogle(body.credential)
  const slug = String(body.workspace || '').trim().toLowerCase()
  const found = (await rawQuery(
    `SELECT * FROM tenants WHERE owner_email = $1 AND provisioned = 1 ${slug ? 'AND slug = $2' : ''}`, slug ? [g.email, slug] : [g.email])).rows
  if (!found.length) throw new HttpError(401, 'No workspace is registered with this Google email. Sign in with your workspace code instead.')
  if (found.length > 1) throw new HttpError(409, 'This email owns several workspaces. Enter the workspace code, then use Google again.', { workspaces: found.map((x) => x.slug) })
  const t = found[0]
  const entry = await getTenant(t.id)
  const sub = await subscriptionState(entry.t, entry.plan)
  if (sub.state === 'suspended') throw new HttpError(403, sub.message)
  return runInTenant(t.prefix, async () => {
    await ensureTenantSchema(t.prefix)
    const u = (await query("SELECT id, active FROM users WHERE username = 'owner'")).rows[0]
    if (!u || !u.active) throw new HttpError(403, 'The owner account is disabled')
    await query('UPDATE users SET last_login = now() WHERE id = $1', [u.id])
    const me = await loadUser(u.id, entry.plan)
    await log({ ...me, ip: clientIp(req) }, { action: 'auth.login', entity: 'user', entityId: u.id, branchId: me.branchId, summary: `${me.fullName} signed in with Google` })
    await rawQuery('UPDATE tenants SET last_login_at = NOW(3) WHERE id = $1', [t.id])
    return { token: await signToken(u.id, t.id), user: { ...me, tenantId: t.id }, subscription: sub, business: { name: t.business_name, workspace: t.slug } }
  })
})

// ---------- subscription (signed-in business; works even when the subscription has lapsed) ----------
route('GET', 'billing/overview', { exempt: true, perm: 'billing.manage' }, async ({ tenant, sub }) => {
  const { t } = tenant
  const [plans, invoices, usage] = await Promise.all([
    activePlans(),
    rawQuery('SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50', [t.id]),
    Promise.all([
      query('SELECT count(*) AS n FROM branches WHERE active = 1'), query('SELECT count(*) AS n FROM users WHERE active = 1'),
      query('SELECT count(*) AS n FROM products WHERE active = 1'),
    ]),
  ])
  const s = await getSettings()
  return {
    subscription: sub, plan: tenant.plan, plans, cycle: t.billing_cycle,
    usage: { branches: usage[0].rows[0].n, users: usage[1].rows[0].n, products: usage[2].rows[0].n },
    invoices: invoices.rows.map((i) => invoiceOut(i, t)).map((i, k) => ({ ...i, token: invoices.rows[k].pay_token })),
    currencySymbol: s.general.currencySymbol, taxPercent: s.billing.taxPercent, taxLabel: s.billing.taxLabel,
  }
})

// Create (or reuse) an invoice to renew or change plan; the client then opens /checkout/<token>.
route('POST', 'billing/checkout', { exempt: true, perm: 'billing.manage' }, async ({ tenant, body }) => {
  const plan = (await rawQuery('SELECT * FROM plans WHERE id = $1 AND active = 1', [need(body.planId, 'Choose a plan')])).rows[0]
  if (!plan) throw new HttpError(400, 'That plan is not available')
  const cycle = body.cycle === 'yearly' ? 'yearly' : 'monthly'
  const p = planOut(plan)
  if (isFreePlan(p)) {
    // Switching to a free plan needs no payment.
    await rawQuery("UPDATE tenants SET plan_id=$2, billing_cycle=$3, status='active', current_period_end=NULL, trial_ends_at=NULL WHERE id=$1", [tenant.t.id, plan.id, cycle])
    forgetTenant(tenant.t.id)
    return { free: true }
  }
  const open = (await rawQuery(
    "SELECT * FROM invoices WHERE tenant_id=$1 AND plan_id=$2 AND cycle=$3 AND status IN ('pending','failed') ORDER BY created_at DESC LIMIT 1", [tenant.t.id, plan.id, cycle])).rows[0]
  const inv = open || await createInvoice({ tenant: tenant.t, plan: p, cycle, promo: true })
  return { token: inv.pay_token }
})
