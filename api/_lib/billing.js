import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { rawQuery, rawTx, runInTenant, ensureTenantSchema, uid, withLock } from './db.js'
import { getSettings, activePromo } from './settings.js'
import { notify, publicBase } from './mailer.js'
import { HttpError } from './auth.js'
import { ALL_PERMISSIONS } from '../../shared/permissions.js'

const DAY = 864e5
export const addMonths = (d, n) => {
  const x = new Date(d)
  const day = x.getUTCDate()
  x.setUTCDate(1)
  x.setUTCMonth(x.getUTCMonth() + n)
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate()
  x.setUTCDate(Math.min(day, last))
  return x
}
export const fmtDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '-')
export const fmtMoney = (s, n) => `${s.general.currencySymbol || s.general.currency} ${Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const parseJson = (v, fallback) => {
  if (v === null || v === undefined) return fallback
  if (typeof v !== 'string') return v
  try { return JSON.parse(v) } catch { return fallback }
}
export const planOut = (p) => p && ({
  id: p.id, slug: p.slug, name: p.name, tagline: p.tagline,
  price_monthly: Number(p.price_monthly), price_yearly: Number(p.price_yearly), trial_days: p.trial_days,
  max_branches: p.max_branches, max_users: p.max_users, max_products: p.max_products,
  features: parseJson(p.features, {}), highlights: parseJson(p.highlights, []),
  popular: !!p.popular, active: !!p.active, sort_order: p.sort_order,
})
export const isFreePlan = (p) => Number(p.price_monthly) === 0 && Number(p.price_yearly) === 0

// ---- tenant lookup (cached briefly: every POS request needs it) ----
const cache = new Map()
export const forgetTenant = (id) => { for (const [k, v] of cache) if (v.t.id === id) cache.delete(k) }

export async function getTenant(id) {
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < 20000) return hit
  const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [id])).rows[0]
  if (!t) return null
  const plan = t.plan_id ? planOut((await rawQuery('SELECT * FROM plans WHERE id = $1', [t.plan_id])).rows[0]) : null
  const entry = { t, plan, at: Date.now() }
  cache.set(id, entry)
  return entry
}

// Where a business stands: active | trial | grace | expired | pending | suspended
export async function subscriptionState(t, plan) {
  const s = await getSettings()
  const grace = Number(s.billing.graceDays) || 0
  const now = Date.now()
  const end = t.current_period_end ? new Date(t.current_period_end).getTime() : null
  const base = {
    status: t.status, plan: plan ? { id: plan.id, name: plan.name } : null, cycle: t.billing_cycle,
    periodEnd: t.current_period_end, trialEndsAt: t.trial_ends_at, graceDays: grace,
  }
  if (t.status === 'suspended' || t.status === 'cancelled') return { ...base, state: 'suspended', blocked: true, message: 'This account has been suspended. Please contact support.' }
  if (!t.provisioned || t.status === 'pending') return { ...base, state: 'pending', blocked: true, message: 'Your subscription payment has not been completed yet.' }
  if (end === null) return { ...base, state: 'active', blocked: false }
  const daysLeft = Math.ceil((end - now) / DAY)
  if (now <= end) return { ...base, state: t.status === 'trial' ? 'trial' : 'active', blocked: false, daysLeft }
  if (now <= end + grace * DAY) return { ...base, state: 'grace', blocked: false, daysLeft, graceLeft: Math.ceil((end + grace * DAY - now) / DAY), message: 'Your subscription has expired. Renew now to avoid being locked out.' }
  return { ...base, state: 'expired', blocked: true, daysLeft, message: 'Your subscription has expired. Renew to continue using the POS.' }
}

// ---- provisioning: create the business's tables, administrator role/user and first branch ----
export async function provisionTenant(t) {
  await ensureTenantSchema(t.prefix)
  await runInTenant(t.prefix, async () => {
    const { tx } = await import('./db.js')
    await tx(async (c) => {
      const n = await c.query('SELECT count(*) AS n FROM users')
      if (n.rows[0].n > 0) return // already provisioned
      const roleId = uid()
      const code = (t.business_name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3) || 'MAIN').toUpperCase()
      await c.query('INSERT INTO branches (id, code, name) VALUES ($1,$2,$3)', [uid(), `${code}1`, 'Main branch'])
      await c.query(`INSERT INTO roles (id, name, description, permissions, is_system) VALUES ($1,'Administrator','Full access to everything',$2,1)`,
        [roleId, JSON.stringify(ALL_PERMISSIONS)])
      await c.query('INSERT INTO users (id, username, full_name, password_hash, role_id) VALUES ($1,$2,$3,$4,$5)',
        [uid(), 'owner', t.owner_name, t.owner_password_hash, roleId])
      await c.query(
        `INSERT INTO audit_logs (id, action, summary) VALUES ($1,'system.setup',$2)`, [uid(), `Workspace created for ${t.business_name}`])
    })
  })
  await rawQuery('UPDATE tenants SET provisioned = 1 WHERE id = $1', [t.id])
  forgetTenant(t.id)
}

// ---- invoices ----
export async function createInvoice({ tenant, plan, cycle, description, promo = false }) {
  const s = await getSettings()
  const list = cycle === 'yearly' ? Number(plan.price_yearly) : Number(plan.price_monthly)
  if (!(list >= 0)) throw new HttpError(400, 'This plan has no price for that billing cycle')
  const sale = promo && list > 0 ? activePromo(s) : null
  const price = sale ? Math.round(list * (100 - sale.percent)) / 100 : list
  const taxRate = Number(s.billing.taxPercent) || 0
  const tax = Math.round(price * taxRate) / 100
  const total = Math.round((price + tax) * 100) / 100
  const id = uid()
  await rawQuery(
    `INSERT INTO invoices (id, tenant_id, plan_id, plan_name, cycle, description, amount, tax, total, currency, pay_token)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, tenant.id, plan.id, plan.name, cycle, description || `${plan.name} plan - ${cycle === 'yearly' ? '1 year' : '1 month'}${sale ? ` (${sale.label}: ${sale.percent}% off)` : ''}`, price, tax, total, s.general.currency, uid()])
  const row = (await rawQuery('SELECT * FROM invoices WHERE id = $1', [id])).rows[0]
  const number = `${s.billing.invoicePrefix || 'INV-'}${String(row.seq).padStart(5, '0')}`
  await rawQuery('UPDATE invoices SET number = $2 WHERE id = $1', [id, number])
  return { ...row, number }
}

// Marks an invoice paid exactly once and applies it to the subscription (extends the period, provisions a new business).
export async function settleInvoice(invoiceId, { method, ref, req } = {}) {
  const result = await withLock(`settle_${invoiceId}`, async () => {
    const inv = (await rawQuery('SELECT * FROM invoices WHERE id = $1', [invoiceId])).rows[0]
    if (!inv) throw new HttpError(404, 'Invoice not found')
    if (inv.status === 'paid') return { already: true, inv }
    const t = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [inv.tenant_id])).rows[0]
    if (!t) throw new HttpError(404, 'Business not found')
    const plan = (await rawQuery('SELECT * FROM plans WHERE id = $1', [inv.plan_id])).rows[0]
    const free = plan && isFreePlan(plan)
    const now = new Date()
    // Renewals stack on top of the remaining time; an expired or new subscription starts now.
    const prevEnd = t.current_period_end ? new Date(t.current_period_end) : null
    const start = prevEnd && prevEnd > now && t.status !== 'trial' ? prevEnd : now
    const end = free ? null : addMonths(start, inv.cycle === 'yearly' ? 12 : 1)
    await rawTx(async (c) => {
      await c.query(`UPDATE invoices SET status='paid', method=$2, payment_ref=$3, paid_at=$4, period_start=$5, period_end=$6, bank_slip=NULL WHERE id=$1`,
        [inv.id, method || inv.method, ref || null, now, start, end])
      await c.query(`UPDATE tenants SET status='active', plan_id=$2, billing_cycle=$3, current_period_end=$4, trial_ends_at=NULL, reminders=NULL WHERE id=$1`,
        [t.id, inv.plan_id, inv.cycle, end])
    })
    forgetTenant(t.id)
    return { inv: { ...inv, status: 'paid', period_end: end }, t, wasProvisioned: !!t.provisioned }
  })
  if (result.already) return result.inv
  const { inv, t } = result
  if (!result.wasProvisioned) await provisionTenant(t)
  const s = await getSettings()
  const base = await publicBase(req)
  const vars = {
    ownerName: t.owner_name, businessName: t.business_name, workspace: t.slug, planName: inv.plan_name, cycle: inv.cycle,
    total: fmtMoney(s, inv.total), invoiceNumber: inv.number, periodEnd: inv.period_end ? fmtDate(inv.period_end) : 'no expiry', username: 'owner',
    loginUrl: `${base}/app/`,
  }
  if (Number(inv.total) > 0) await notify('payment_received', vars, { customerEmail: t.owner_email, req, link: `/admin/businesses/${t.id}` })
  if (!result.wasProvisioned) await notify('account_activated', vars, { customerEmail: t.owner_email, req, link: `/admin/businesses/${t.id}` })
  return inv
}

// Starts a trial (or a free plan) without a payment.
export async function activateWithoutPayment(t, plan, cycle, req) {
  const s = await getSettings()
  const free = isFreePlan(plan)
  const end = free ? null : new Date(Date.now() + plan.trial_days * DAY)
  await rawQuery(`UPDATE tenants SET status=$2, plan_id=$3, billing_cycle=$4, trial_ends_at=$5, current_period_end=$5 WHERE id=$1`,
    [t.id, free ? 'active' : 'trial', plan.id, cycle, end])
  forgetTenant(t.id)
  const fresh = (await rawQuery('SELECT * FROM tenants WHERE id = $1', [t.id])).rows[0]
  await provisionTenant(fresh)
  const base = await publicBase(req)
  await notify('account_activated', {
    ownerName: t.owner_name, businessName: t.business_name, workspace: t.slug, username: 'owner', loginUrl: `${base}/app/`,
    planName: plan.name, periodEnd: end ? fmtDate(end) : 'no expiry', total: fmtMoney(s, 0), cycle,
  }, { customerEmail: t.owner_email, req, link: `/admin/businesses/${t.id}` })
}

export const newPrefix = () => `t_${randomBytes(4).toString('hex')}_`

export async function createTenant({ businessName, ownerName, email, phone, slug, password, planId, cycle, notes }) {
  const hash = await bcrypt.hash(password, 10)
  const id = uid()
  await rawQuery(
    `INSERT INTO tenants (id, prefix, slug, business_name, owner_name, owner_email, owner_phone, owner_password_hash, status, plan_id, billing_cycle, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10,$11)`,
    [id, newPrefix(), slug, businessName, ownerName, email, phone || null, hash, planId, cycle, notes || null])
  return (await rawQuery('SELECT * FROM tenants WHERE id = $1', [id])).rows[0]
}

// Renewal / expiry reminders. Safe to call as often as you like: each reminder is sent once per period.
export async function runDailyJobs() {
  const s = await getSettings()
  const days = String(s.notifications.reminderDays || '').split(',').map((x) => Number(x.trim())).filter((n) => n > 0).sort((a, b) => a - b)
  const now = Date.now()
  const { rows } = await rawQuery(
    `SELECT t.*, p.name AS plan_name FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id
      WHERE t.provisioned = 1 AND t.status IN ('active','trial') AND t.current_period_end IS NOT NULL`)
  let sent = 0
  for (const t of rows) {
    const end = new Date(t.current_period_end).getTime()
    const left = Math.ceil((end - now) / DAY)
    const done = parseJson(t.reminders, {})
    const base = await publicBase()
    const vars = { ownerName: t.owner_name, businessName: t.business_name, workspace: t.slug, planName: t.plan_name, periodEnd: fmtDate(end), daysLeft: left, loginUrl: `${base}/app/` }
    if (left > 0) {
      const due = days.find((d) => left <= d)
      if (due !== undefined && !done[`d${due}`]) {
        done[`d${due}`] = true
        await rawQuery('UPDATE tenants SET reminders = $2 WHERE id = $1', [t.id, JSON.stringify(done)])
        await notify('expiring', vars, { customerEmail: t.owner_email, link: `/admin/businesses/${t.id}` })
        sent++
      }
    } else if (!done.expired) {
      done.expired = true
      await rawQuery('UPDATE tenants SET reminders = $2 WHERE id = $1', [t.id, JSON.stringify(done)])
      await notify('expired', vars, { customerEmail: t.owner_email, link: `/admin/businesses/${t.id}` })
      sent++
    }
  }
  return { checked: rows.length, sent }
}
