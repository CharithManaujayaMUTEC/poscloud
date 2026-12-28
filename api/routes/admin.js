import { verifyGoogle } from '../_lib/google.js'
import bcrypt from 'bcryptjs'
import { rawQuery, rawTx, runInTenant, ensureTenantSchema, dropTenantTables, query, uid, withLock } from '../_lib/db.js'
import { HttpError, signAdminToken, signToken } from '../_lib/auth.js'
import { route, need, nullable, isEmail } from '../_lib/router.js'
import { getSettings, saveSection, maskSecrets, seedDefaultPlans } from '../_lib/settings.js'
import { sendMail, notify, publicBase } from '../_lib/mailer.js'
import {
  planOut, createTenant, createInvoice, settleInvoice, provisionTenant, forgetTenant, getTenant, subscriptionState, addMonths, runDailyJobs,
} from '../_lib/billing.js'
import { clientIp } from '../_lib/audit.js'

const A = { scope: 'admin' }
const OWNER = { scope: 'admin', owner: true }
const adminLog = (admin, action, summary) =>
  rawQuery('INSERT INTO admin_audit (id, admin_id, admin_name, action, summary, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [uid(), admin?.id || null, admin?.name || null, action, String(summary).slice(0, 500), admin?.ip || null]).catch(() => {})
const adminOut = (a) => ({ id: a.id, email: a.email, name: a.name, role: a.role, active: !!a.active, last_login: a.last_login, created_at: a.created_at })

// ---------- first-run setup & sign-in ----------
route('GET', 'admin/setup/status', { public: true }, async () => {
  const n = (await rawQuery('SELECT count(*) AS n FROM admins')).rows[0].n
  return { needsSetup: n === 0 }
})
route('POST', 'admin/setup', { public: true }, async ({ body, req }) => {
  const email = need(body.email, 'Email is required').toLowerCase()
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address')
  const password = need(body.password, 'Password is required')
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  const name = need(body.name, 'Name is required')
  const hash = await bcrypt.hash(password, 10)
  const id = await withLock('poscloud_setup', async () => {
    if ((await rawQuery('SELECT count(*) AS n FROM admins')).rows[0].n > 0) throw new HttpError(409, 'Setup has already been completed')
    const id = uid()
    await rawQuery("INSERT INTO admins (id, email, name, password_hash, role) VALUES ($1,$2,$3,$4,'owner')", [id, email, name, hash])
    await seedDefaultPlans()
    const g = (await getSettings()).general
    await saveSection('general', { ...g, siteName: body.siteName ? String(body.siteName).trim().slice(0, 60) : g.siteName, supportEmail: email })
    return id
  })
  await adminLog({ id, name, ip: clientIp(req) }, 'system.setup', `Platform set up by ${email}`)
  return { token: await signAdminToken(id), admin: { id, email, name, role: 'owner' } }
})
route('POST', 'admin/auth/login', { public: true }, async ({ body, req }) => {
  const email = need(body.email, 'Email is required').toLowerCase()
  const a = (await rawQuery('SELECT * FROM admins WHERE email = $1', [email])).rows[0]
  if (!a || !(await bcrypt.compare(need(body.password, 'Password is required'), a.password_hash))) {
    await adminLog({ ip: clientIp(req) }, 'auth.failed', `Failed admin sign-in for ${email}`)
    throw new HttpError(401, 'Wrong email or password')
  }
  if (!a.active) throw new HttpError(403, 'This account is disabled')
  await rawQuery('UPDATE admins SET last_login = NOW(3) WHERE id = $1', [a.id])
  await seedDefaultPlans() // no-op once plans exist (admin created by SQL has not been through the setup wizard)
  await adminLog({ ...a, ip: clientIp(req) }, 'auth.login', `${a.name} signed in`)
  return { token: await signAdminToken(a.id), admin: adminOut(a) }
})
route('POST', 'admin/auth/google', { public: true }, async ({ body, req }) => {
  const g = await verifyGoogle(body.credential)
  const a = (await rawQuery('SELECT * FROM admins WHERE email = $1', [g.email])).rows[0]
  if (!a) {
    await adminLog({ ip: clientIp(req) }, 'auth.failed', `Google sign-in for unknown admin ${g.email}`)
    throw new HttpError(401, 'No administrator account uses this Google email')
  }
  if (!a.active) throw new HttpError(403, 'This account is disabled')
  await rawQuery('UPDATE admins SET last_login = NOW(3) WHERE id = $1', [a.id])
  await seedDefaultPlans() // no-op once plans exist (admin created by SQL has not been through the setup wizard)
  await adminLog({ ...a, ip: clientIp(req) }, 'auth.login', `${a.name} signed in with Google`)
  return { token: await signAdminToken(a.id), admin: adminOut(a) }
})
route('GET', 'admin/auth/me', A, async ({ admin }) => ({ admin: adminOut(admin) }))
route('POST', 'admin/auth/password', A, async ({ admin, body }) => {
  if (!(await bcrypt.compare(String(body.current || ''), admin.password_hash))) throw new HttpError(400, 'Current password is wrong')
  const np = need(body.password, 'New password is required')
  if (np.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  await rawQuery('UPDATE admins SET password_hash = $2 WHERE id = $1', [admin.id, await bcrypt.hash(np, 10)])
  await adminLog(admin, 'auth.password', `${admin.name} changed their password`)
  return { ok: true }
})

// ---------- dashboard ----------
route('GET', 'admin/dashboard', A, async () => {
  await runDailyJobs().catch(() => {}) // opportunistic: renewal reminders even without a cron
  const [counts, rev, series, signups, pending, mrr, expiring] = await Promise.all([
    rawQuery(`SELECT status, count(*) AS n FROM tenants GROUP BY status`),
    rawQuery(`SELECT COALESCE(SUM(CASE WHEN paid_at >= DATE_FORMAT(NOW(), '%Y-%m-01') THEN total END),0) AS month, COALESCE(SUM(total),0) AS total FROM invoices WHERE status='paid'`),
    rawQuery(`SELECT DATE_FORMAT(paid_at, '%Y-%m') AS month, SUM(total) AS revenue, count(*) AS n FROM invoices WHERE status='paid' AND paid_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH) GROUP BY month ORDER BY month`),
    rawQuery(`SELECT t.id, t.business_name, t.owner_name, t.status, t.created_at, p.name AS plan_name FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id ORDER BY t.created_at DESC LIMIT 8`),
    rawQuery(`SELECT i.id, i.number, i.total, i.currency, i.created_at, t.business_name FROM invoices i JOIN tenants t ON t.id = i.tenant_id WHERE i.status = 'awaiting_review' ORDER BY i.created_at`),
    rawQuery(`SELECT COALESCE(SUM(CASE WHEN t.billing_cycle='yearly' THEN p.price_yearly/12 ELSE p.price_monthly END),0) AS mrr
                FROM tenants t JOIN plans p ON p.id = t.plan_id WHERE t.status = 'active' AND t.provisioned = 1`),
    rawQuery(`SELECT t.id, t.business_name, t.current_period_end, t.status FROM tenants t
               WHERE t.provisioned = 1 AND t.status IN ('active','trial') AND t.current_period_end IS NOT NULL AND t.current_period_end < DATE_ADD(NOW(), INTERVAL 7 DAY)
               ORDER BY t.current_period_end LIMIT 10`),
  ])
  const by = Object.fromEntries(counts.rows.map((r) => [r.status, r.n]))
  return {
    tenants: by, totalTenants: counts.rows.reduce((s, r) => s + r.n, 0), revenueMonth: rev.rows[0].month, revenueTotal: rev.rows[0].total,
    mrr: Math.round(mrr.rows[0].mrr), series: series.rows, recent: signups.rows, awaiting: pending.rows, expiring: expiring.rows,
  }
})

// ---------- businesses (tenants) ----------
const TENANT_LIST = `SELECT t.id, t.slug, t.business_name, t.owner_name, t.owner_email, t.owner_phone, t.status, t.billing_cycle, t.current_period_end, t.trial_ends_at,
  t.provisioned, t.created_at, t.last_login_at, t.plan_id, p.name AS plan_name FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id`
route('GET', 'admin/tenants', A, async ({ query: q }) => {
  const like = q.q ? `%${q.q}%` : null
  const { rows } = await rawQuery(
    `${TENANT_LIST} WHERE ($1 IS NULL OR t.status = $1) AND ($2 IS NULL OR t.plan_id = $2)
       AND ($3 IS NULL OR t.business_name LIKE $3 OR t.owner_email LIKE $3 OR t.slug LIKE $3 OR t.owner_name LIKE $3)
     ORDER BY t.created_at DESC LIMIT 500`, [q.status || null, q.plan || null, like])
  return rows
})

async function tenantUsage(t) {
  if (!t.provisioned) return null
  try {
    await ensureTenantSchema(t.prefix)
    return await runInTenant(t.prefix, async () => {
      const [u, b, p, o, last] = await Promise.all([
        query('SELECT count(*) AS n FROM users WHERE active = 1'), query('SELECT count(*) AS n FROM branches WHERE active = 1'),
        query('SELECT count(*) AS n FROM products WHERE active = 1'),
        query("SELECT count(*) AS n, COALESCE(SUM(total),0) AS revenue FROM orders WHERE status = 'completed'"),
        query('SELECT MAX(created_at) AS at FROM orders'),
      ])
      return { users: u.rows[0].n, branches: b.rows[0].n, products: p.rows[0].n, orders: o.rows[0].n, revenue: o.rows[0].revenue, lastOrder: last.rows[0].at }
    })
  } catch { return null }
}

route('GET', 'admin/tenants/:id', A, async ({ params }) => {
  const t = (await rawQuery(`${TENANT_LIST} WHERE t.id = $1`, [params.id])).rows[0]
  if (!t) throw new HttpError(404, 'Business not found')
  const raw = (await rawQuery('SELECT prefix, notes FROM tenants WHERE id = $1', [params.id])).rows[0]
  const invoices = (await rawQuery('SELECT id, number, plan_name, cycle, total, currency, status, method, created_at, paid_at, period_end FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC', [params.id])).rows
  const acceptances = (await rawQuery('SELECT name, email, accepted_at, ip, user_agent, terms_hash, notice FROM terms_acceptances WHERE tenant_id = $1 ORDER BY accepted_at DESC', [params.id])).rows
  const entry = await getTenant(params.id)
  return { ...t, notes: raw.notes, invoices, acceptances, usage: await tenantUsage({ ...t, prefix: raw.prefix }), subscription: await subscriptionState(entry.t, entry.plan) }
})

route('POST', 'admin/tenants', A, async ({ admin, body }) => {
  const slug = need(body.workspace, 'Workspace code is required').toLowerCase()
  if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(slug)) throw new HttpError(400, 'Workspace code must be 3-30 letters, numbers or dashes')
  if ((await rawQuery('SELECT 1 FROM tenants WHERE slug = $1', [slug])).rows.length) throw new HttpError(409, 'Workspace code already exists')
  const email = need(body.email, 'Email is required').toLowerCase()
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address')
  const password = need(body.password, 'Password is required')
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  const plan = (await rawQuery('SELECT * FROM plans WHERE id = $1', [need(body.planId, 'Choose a plan')])).rows[0]
  if (!plan) throw new HttpError(400, 'Plan not found')
  const months = Math.max(0, Math.min(60, Number(body.months) || 0))
  const t = await createTenant({
    businessName: need(body.businessName, 'Business name is required'), ownerName: need(body.ownerName, 'Owner name is required'),
    email, phone: nullable(body.phone), slug, password, planId: plan.id, cycle: 'monthly', notes: nullable(body.notes),
  })
  await provisionTenant(t)
  const end = months ? addMonths(new Date(), months) : null
  await rawQuery("UPDATE tenants SET status='active', current_period_end=$2 WHERE id=$1", [t.id, end])
  forgetTenant(t.id)
  await adminLog(admin, 'tenant.create', `Created business ${t.business_name} (${slug})`)
  return { id: t.id }
})

route('PUT', 'admin/tenants/:id', A, async ({ admin, params, body }) => {
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [params.id])).rows[0]
  if (!t) throw new HttpError(404, 'Business not found')
  const status = ['pending', 'trial', 'active', 'suspended', 'cancelled'].includes(body.status) ? body.status : t.status
  const end = body.currentPeriodEnd === '' || body.currentPeriodEnd === null ? null : body.currentPeriodEnd ? new Date(body.currentPeriodEnd) : t.current_period_end
  if (end instanceof Date && isNaN(end)) throw new HttpError(400, 'Invalid end date')
  await rawQuery(
    `UPDATE tenants SET business_name=$2, owner_name=$3, owner_email=$4, owner_phone=$5, status=$6, plan_id=$7, billing_cycle=$8, current_period_end=$9, notes=$10, reminders=NULL WHERE id=$1`,
    [t.id, need(body.businessName ?? t.business_name, 'Business name is required'), need(body.ownerName ?? t.owner_name, 'Owner name is required'),
      need(body.ownerEmail ?? t.owner_email, 'Email is required'), nullable(body.ownerPhone ?? t.owner_phone), status, body.planId || t.plan_id,
      body.billingCycle === 'yearly' ? 'yearly' : 'monthly', end, nullable(body.notes)])
  forgetTenant(t.id)
  await adminLog(admin, 'tenant.update', `Updated ${t.business_name}: status ${status}, until ${end ? new Date(end).toISOString().slice(0, 10) : 'no expiry'}`)
  return { ok: true }
})

route('POST', 'admin/tenants/:id/extend', A, async ({ admin, params, body }) => {
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [params.id])).rows[0]
  if (!t) throw new HttpError(404, 'Business not found')
  const days = Number(body.days) || 0, months = Number(body.months) || 0
  if (!days && !months) throw new HttpError(400, 'Enter days or months to add')
  const from = t.current_period_end && new Date(t.current_period_end) > new Date() ? new Date(t.current_period_end) : new Date()
  const end = new Date(addMonths(from, months).getTime() + days * 864e5)
  await rawQuery("UPDATE tenants SET current_period_end=$2, status=IF(status IN ('pending','suspended','cancelled'), 'active', status), reminders=NULL WHERE id=$1", [t.id, end])
  forgetTenant(t.id)
  if (!t.provisioned) await provisionTenant(t)
  await adminLog(admin, 'tenant.extend', `Extended ${t.business_name} to ${end.toISOString().slice(0, 10)}`)
  return { currentPeriodEnd: end }
})

route('POST', 'admin/tenants/:id/reset-password', A, async ({ admin, params, body }) => {
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [params.id])).rows[0]
  if (!t || !t.provisioned) throw new HttpError(404, 'Business not found or not active yet')
  const pw = need(body.password, 'New password is required')
  if (pw.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  const hash = await bcrypt.hash(pw, 10)
  await ensureTenantSchema(t.prefix)
  await runInTenant(t.prefix, () => query("UPDATE users SET password_hash = $1, active = 1 WHERE username = 'owner'", [hash]))
  await adminLog(admin, 'tenant.password', `Reset the owner password of ${t.business_name}`)
  return { ok: true }
})

// Opens the POS as the business administrator (for support). Short-lived token, recorded in the audit log.
route('POST', 'admin/tenants/:id/impersonate', A, async ({ admin, params }) => {
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [params.id])).rows[0]
  if (!t || !t.provisioned) throw new HttpError(404, 'Business not found or not active yet')
  await ensureTenantSchema(t.prefix)
  const u = await runInTenant(t.prefix, async () =>
    (await query('SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.is_system = 1 AND u.active = 1 ORDER BY u.created_at LIMIT 1')).rows[0])
  if (!u) throw new HttpError(404, 'No administrator user found')
  await adminLog(admin, 'tenant.impersonate', `Opened ${t.business_name} as its administrator`)
  return { token: await signToken(u.id, t.id, { imp: true, expiresIn: '2h' }) }
})

route('DELETE', 'admin/tenants/:id', OWNER, async ({ admin, params, query: q }) => {
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [params.id])).rows[0]
  if (!t) throw new HttpError(404, 'Business not found')
  if (q.confirm !== t.slug) throw new HttpError(400, 'Type the workspace code to confirm deletion')
  await dropTenantTables(t.prefix)
  await rawTx(async (c) => {
    await c.query('DELETE FROM invoices WHERE tenant_id = $1', [t.id])
    await c.query('DELETE FROM tenants WHERE id = $1', [t.id])
  })
  forgetTenant(t.id)
  await adminLog(admin, 'tenant.delete', `Deleted business ${t.business_name} (${t.slug}) and all its data`)
  return { ok: true }
})

// ---------- plans ----------
route('GET', 'admin/plans', A, async () => {
  const { rows } = await rawQuery('SELECT p.*, (SELECT count(*) FROM tenants t WHERE t.plan_id = p.id) AS tenant_count FROM plans p ORDER BY p.sort_order, p.price_monthly')
  return rows.map((p) => ({ ...planOut(p), tenant_count: p.tenant_count }))
})
const optInt = (v) => (v === null || v === undefined || v === '' ? null : Math.max(0, Math.floor(Number(v))))
function planFields(b) {
  const pm = Number(b.price_monthly), py = Number(b.price_yearly)
  if (!(pm >= 0) || !(py >= 0)) throw new HttpError(400, 'Prices must be 0 or more')
  return [need(b.name, 'Plan name is required'), nullable(b.tagline), pm, py, Math.max(0, Math.floor(Number(b.trial_days) || 0)),
    optInt(b.max_branches), optInt(b.max_users), optInt(b.max_products), JSON.stringify(b.features || {}),
    JSON.stringify((Array.isArray(b.highlights) ? b.highlights : []).map((x) => String(x).trim()).filter(Boolean)),
    b.popular ? 1 : 0, b.active === false ? 0 : 1, Math.floor(Number(b.sort_order) || 0)]
}
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'plan'
route('POST', 'admin/plans', OWNER, async ({ admin, body }) => {
  const f = planFields(body)
  const id = uid()
  let slug = slugify(body.slug || body.name)
  if ((await rawQuery('SELECT 1 FROM plans WHERE slug = $1', [slug])).rows.length) slug += '-' + id.slice(0, 4)
  if (body.popular) await rawQuery('UPDATE plans SET popular = 0')
  await rawQuery(`INSERT INTO plans (id, slug, name, tagline, price_monthly, price_yearly, trial_days, max_branches, max_users, max_products, features, highlights, popular, active, sort_order)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`, [id, slug, ...f])
  await adminLog(admin, 'plan.create', `Created plan ${body.name}`)
  return { id }
})
route('PUT', 'admin/plans/:id', OWNER, async ({ admin, params, body }) => {
  const f = planFields(body)
  if (body.popular) await rawQuery('UPDATE plans SET popular = 0 WHERE id <> $1', [params.id])
  await rawQuery(`UPDATE plans SET name=$2, tagline=$3, price_monthly=$4, price_yearly=$5, trial_days=$6, max_branches=$7, max_users=$8, max_products=$9,
                  features=$10, highlights=$11, popular=$12, active=$13, sort_order=$14 WHERE id=$1`, [params.id, ...f])
  for (const t of (await rawQuery('SELECT id FROM tenants WHERE plan_id = $1', [params.id])).rows) forgetTenant(t.id) // limits apply immediately
  await adminLog(admin, 'plan.update', `Updated plan ${body.name}`)
  return { ok: true }
})
route('DELETE', 'admin/plans/:id', OWNER, async ({ admin, params }) => {
  const n = (await rawQuery('SELECT count(*) AS n FROM tenants WHERE plan_id = $1', [params.id])).rows[0].n
  if (n > 0) throw new HttpError(409, `${n} business(es) use this plan. Deactivate it instead of deleting.`)
  await rawQuery('DELETE FROM plans WHERE id = $1', [params.id])
  await adminLog(admin, 'plan.delete', 'Deleted a plan')
  return { ok: true }
})

// ---------- invoices & payments ----------
route('GET', 'admin/invoices', A, async ({ query: q }) => {
  const like = q.q ? `%${q.q}%` : null
  const { rows } = await rawQuery(
    `SELECT i.id, i.number, i.tenant_id, t.business_name, t.slug, i.plan_name, i.cycle, i.total, i.currency, i.status, i.method, i.payment_ref, i.created_at, i.paid_at, i.period_end,
            (i.bank_slip IS NOT NULL) AS has_slip
       FROM invoices i JOIN tenants t ON t.id = i.tenant_id
      WHERE ($1 IS NULL OR i.status = $1) AND ($2 IS NULL OR t.business_name LIKE $2 OR i.number LIKE $2)
      ORDER BY i.created_at DESC LIMIT 300`, [q.status || null, like])
  return rows
})
route('GET', 'admin/invoices/:id', A, async ({ params }) => {
  const i = (await rawQuery('SELECT i.*, t.business_name, t.owner_name, t.owner_email, t.slug FROM invoices i JOIN tenants t ON t.id = i.tenant_id WHERE i.id = $1', [params.id])).rows[0]
  if (!i) throw new HttpError(404, 'Invoice not found')
  return i
})
route('POST', 'admin/invoices/:id/approve', A, async ({ admin, params, req }) => {
  const inv = await settleInvoice(params.id, { method: 'bank', ref: 'bank-approved', req })
  await adminLog(admin, 'invoice.approve', `Approved payment ${inv.number}`)
  return { ok: true }
})
route('POST', 'admin/invoices/:id/mark-paid', A, async ({ admin, params, body, req }) => {
  const inv = await settleInvoice(params.id, { method: 'manual', ref: nullable(body.ref) || 'manual', req })
  await adminLog(admin, 'invoice.paid', `Marked invoice ${inv.number} as paid`)
  return { ok: true }
})
route('POST', 'admin/invoices/:id/reject', A, async ({ admin, params, body, req }) => {
  const i = (await rawQuery('SELECT i.*, t.owner_name, t.owner_email FROM invoices i JOIN tenants t ON t.id = i.tenant_id WHERE i.id = $1', [params.id])).rows[0]
  if (!i) throw new HttpError(404, 'Invoice not found')
  if (i.status === 'paid') throw new HttpError(409, 'Invoice is already paid')
  const reason = need(body.reason, 'Give a reason').slice(0, 255)
  await rawQuery("UPDATE invoices SET status='pending', reject_reason=$2, bank_slip=NULL WHERE id=$1", [i.id, reason])
  const base = await publicBase(req)
  await notify('bank_rejected', { ownerName: i.owner_name, invoiceNumber: i.number, reason, payUrl: `${base}/checkout/${i.pay_token}` }, { customerEmail: i.owner_email, req })
  await adminLog(admin, 'invoice.reject', `Rejected bank transfer ${i.number}: ${reason}`)
  return { ok: true }
})
route('POST', 'admin/tenants/:id/invoice', A, async ({ admin, params, body }) => {
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [params.id])).rows[0]
  const plan = (await rawQuery('SELECT * FROM plans WHERE id = $1', [need(body.planId, 'Choose a plan')])).rows[0]
  if (!t || !plan) throw new HttpError(404, 'Not found')
  const inv = await createInvoice({ tenant: t, plan: planOut(plan), cycle: body.cycle === 'yearly' ? 'yearly' : 'monthly' })
  await adminLog(admin, 'invoice.create', `Created invoice ${inv.number} for ${t.business_name}`)
  return { id: inv.id, token: inv.pay_token }
})

// ---------- settings (general, billing, payments, email, notifications, website) ----------
const SECTIONS = ['general', 'billing', 'payments', 'email', 'notifications', 'google', 'site']
route('GET', 'admin/settings', OWNER, async ({ req }) => {
  const s = await getSettings()
  const out = {}
  for (const k of SECTIONS) out[k] = maskSecrets(k, s[k])
  return { settings: out, notifyUrl: `${await publicBase(req)}/api/site/payhere/notify` }
})
route('PUT', 'admin/settings/:section', OWNER, async ({ admin, params, body }) => {
  if (!SECTIONS.includes(params.section)) throw new HttpError(404, 'Unknown section')
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid settings')
  if (params.section === 'general' && body.logo && String(body.logo).length > 300000) throw new HttpError(400, 'Logo is too large (max ~200 KB)')
  const saved = await saveSection(params.section, body)
  await adminLog(admin, 'settings.update', `Updated ${params.section} settings`)
  return { settings: maskSecrets(params.section, saved) }
})
route('POST', 'admin/settings-email-test', OWNER, async ({ admin, body }) => {
  const to = need(body.to, 'Recipient is required')
  if (!isEmail(to)) throw new HttpError(400, 'Enter a valid email address')
  const r = await sendMail({ to, subject: 'Test email', text: 'If you can read this, your email settings work.', event: 'test' })
  if (!r.ok) throw new HttpError(400, `Could not send: ${r.error}`)
  await adminLog(admin, 'settings.email_test', `Sent a test email to ${to}`)
  return { ok: true }
})
route('GET', 'admin/email-log', OWNER, async () => (await rawQuery('SELECT * FROM email_log ORDER BY created_at DESC LIMIT 100')).rows)

// ---------- bell, messages, staff, logs ----------
route('GET', 'admin/notifications', A, async () => {
  const [list, unread, awaiting] = await Promise.all([
    rawQuery('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50'),
    rawQuery('SELECT count(*) AS n FROM notifications WHERE is_read = 0'),
    rawQuery("SELECT count(*) AS n FROM invoices WHERE status = 'awaiting_review'"),
  ])
  return { items: list.rows, unread: unread.rows[0].n, awaitingReview: awaiting.rows[0].n }
})
route('POST', 'admin/notifications/read', A, async ({ body }) => {
  if (body.id) await rawQuery('UPDATE notifications SET is_read = 1 WHERE id = $1', [body.id])
  else await rawQuery('UPDATE notifications SET is_read = 1')
  return { ok: true }
})
route('GET', 'admin/messages', A, async () => (await rawQuery('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200')).rows)
route('PUT', 'admin/messages/:id', A, async ({ params, body }) => {
  await rawQuery('UPDATE contact_messages SET status = $2 WHERE id = $1', [params.id, body.status === 'done' ? 'done' : 'new'])
  return { ok: true }
})
route('GET', 'admin/staff', OWNER, async () => (await rawQuery('SELECT * FROM admins ORDER BY created_at')).rows.map(adminOut))
route('POST', 'admin/staff', OWNER, async ({ admin, body }) => {
  const email = need(body.email, 'Email is required').toLowerCase()
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address')
  const pw = need(body.password, 'Password is required')
  if (pw.length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
  if ((await rawQuery('SELECT 1 FROM admins WHERE email = $1', [email])).rows.length) throw new HttpError(409, 'That email already exists')
  await rawQuery('INSERT INTO admins (id, email, name, password_hash, role) VALUES ($1,$2,$3,$4,$5)',
    [uid(), email, need(body.name, 'Name is required'), await bcrypt.hash(pw, 10), body.role === 'owner' ? 'owner' : 'staff'])
  await adminLog(admin, 'staff.create', `Added admin user ${email}`)
  return { ok: true }
})
route('PUT', 'admin/staff/:id', OWNER, async ({ admin, params, body }) => {
  if (params.id === admin.id && (body.active === false || body.role === 'staff')) throw new HttpError(400, 'You cannot disable or demote yourself')
  let sql = 'UPDATE admins SET name=$2, role=$3, active=$4'
  const p = [params.id, need(body.name, 'Name is required'), body.role === 'owner' ? 'owner' : 'staff', body.active === false ? 0 : 1]
  if (body.password) {
    if (String(body.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters')
    sql += ', password_hash=$5'
    p.push(await bcrypt.hash(String(body.password), 10))
  }
  await rawQuery(`${sql} WHERE id=$1`, p)
  await adminLog(admin, 'staff.update', `Updated admin user ${body.name}`)
  return { ok: true }
})
route('GET', 'admin/logs', A, async () => (await rawQuery('SELECT * FROM admin_audit ORDER BY created_at DESC LIMIT 200')).rows)

// ---------- scheduled job (Vercel cron or any pinger); idempotent ----------
route('GET', 'cron/daily', { public: true }, async () => runDailyJobs())

// ---------- traffic & marketing analytics ----------
const channelOf = (r) => {
  const src = r.us || '', med = r.um || '', ref = r.ref || ''
  if (r.fb || /^(facebook|fb|instagram|ig|meta)$/.test(src) || /(cpc|paid|ad|ads)/.test(med)) return 'Meta ads'
  if (/whatsapp|wa\.me/.test(src + ref)) return 'WhatsApp'
  if (/facebook|instagram|fb\.com|l\.facebook/.test(ref)) return 'Facebook / Instagram (free)'
  if (/linkedin|lnkd/.test(src + ref)) return 'LinkedIn'
  if (/google/.test(src + ref)) return 'Google'
  if (/youtube|youtu\.be/.test(src + ref)) return 'YouTube'
  if (src) return `Other (${src})`
  if (ref) return `Other (${ref})`
  return 'Direct'
}
const tally = (map, key, add) => { const o = map.get(key) || { name: key, visitors: 0, signups: 0, purchases: 0 }; o.visitors += 1; o.signups += add.su ? 1 : 0; o.purchases += add.pu ? 1 : 0; map.set(key, o) }
route('GET', 'admin/analytics', A, async ({ query: q }) => {
  const days = Math.min(365, Math.max(1, parseInt(q.days, 10) || 30))
  const [vis, daily, pages, clicks, bySid, depthRows, homeSessions] = await Promise.all([
    rawQuery(`SELECT vid, MAX(utm_source) AS us, MAX(utm_medium) AS um, MAX(utm_campaign) AS uc, MAX(ref_host) AS ref, MAX(fbclid) AS fb, MAX(device) AS device, MAX(country) AS country,
        SUM(type='pageview') AS pv, SUM(type='click') AS cl, SUM(type='pageview' AND path='/signup') AS sp, SUM(type='signup') AS su,
        SUM(type='checkout') AS co, SUM(type='purchase') AS pu, COALESCE(SUM(CASE WHEN type='purchase' THEN value END),0) AS rev
      FROM site_events WHERE ts >= DATE_SUB(NOW(), INTERVAL $1 DAY) GROUP BY vid LIMIT 100000`, [days]),
    rawQuery(`SELECT DATE_FORMAT(ts, '%Y-%m-%d') AS d, COUNT(DISTINCT vid) AS visitors, SUM(type='pageview') AS pageviews, SUM(type='click') AS clicks,
        SUM(type='signup') AS signups, SUM(type='purchase') AS purchases
      FROM site_events WHERE ts >= DATE_SUB(NOW(), INTERVAL $1 DAY) GROUP BY d ORDER BY d`, [days]),
    rawQuery(`SELECT path, COUNT(*) AS views, COUNT(DISTINCT vid) AS visitors FROM site_events WHERE type='pageview' AND ts >= DATE_SUB(NOW(), INTERVAL $1 DAY) GROUP BY path ORDER BY views DESC LIMIT 10`, [days]),
    rawQuery(`SELECT label, COUNT(*) AS n FROM site_events WHERE type='click' AND label IS NOT NULL AND ts >= DATE_SUB(NOW(), INTERVAL $1 DAY) GROUP BY label ORDER BY n DESC LIMIT 12`, [days]),
    rawQuery(`SELECT sid, SUM(type='pageview') AS pv, SUM(type='click') AS cl FROM site_events WHERE ts >= DATE_SUB(NOW(), INTERVAL $1 DAY) GROUP BY sid LIMIT 100000`, [days]),
    rawQuery(`SELECT label, COUNT(DISTINCT sid) AS n FROM site_events WHERE type IN ('scroll','time') AND path='/' AND label IS NOT NULL AND ts >= DATE_SUB(NOW(), INTERVAL $1 DAY) GROUP BY label`, [days]),
    rawQuery(`SELECT COUNT(DISTINCT sid) AS n FROM site_events WHERE type='pageview' AND path='/' AND ts >= DATE_SUB(NOW(), INTERVAL $1 DAY)`, [days]),
  ])
  const n = (v) => Number(v) || 0
  const channels = new Map(), campaigns = new Map(), devices = new Map(), countries = new Map()
  const funnel = { visitors: 0, signupPage: 0, signedUp: 0, checkout: 0, paid: 0 }
  let revenue = 0, pageviews = 0, clickTotal = 0
  for (const r of vis.rows) {
    const add = { su: n(r.su) > 0, pu: n(r.pu) > 0 }
    funnel.visitors++; if (n(r.sp) > 0) funnel.signupPage++; if (add.su) funnel.signedUp++; if (n(r.co) > 0) funnel.checkout++; if (add.pu) funnel.paid++
    revenue += n(r.rev); pageviews += n(r.pv); clickTotal += n(r.cl)
    tally(channels, channelOf(r), add)
    if (r.uc) tally(campaigns, r.uc, add)
    tally(devices, r.device || 'unknown', add)
    tally(countries, r.country || 'Unknown', add)
  }
  const top = (m, k = 10) => [...m.values()].sort((a, b) => b.visitors - a.visitors).slice(0, k)
  const sessions = bySid.rows.length
  const bounced = bySid.rows.filter((s) => n(s.pv) <= 1 && n(s.cl) === 0).length
  return {
    days,
    kpis: { visitors: funnel.visitors, sessions, pageviews, clicks: clickTotal, signups: funnel.signedUp, purchases: funnel.paid, revenue,
      conversion: funnel.visitors ? (funnel.signedUp / funnel.visitors) * 100 : 0, bounceRate: sessions ? (bounced / sessions) * 100 : 0 },
    funnel, daily: daily.rows.map((r) => ({ d: r.d, visitors: n(r.visitors), pageviews: n(r.pageviews), clicks: n(r.clicks), signups: n(r.signups), purchases: n(r.purchases) })),
    channels: top(channels), campaigns: top(campaigns), devices: top(devices), countries: top(countries),
    depth: { sessions: n(homeSessions.rows[0]?.n), rows: depthRows.rows.map((r) => ({ label: r.label, n: n(r.n) })) },
    pages: pages.rows.map((r) => ({ path: r.path, views: n(r.views), visitors: n(r.visitors) })), clicks: clicks.rows.map((r) => ({ label: r.label, n: n(r.n) })),
  }
})
