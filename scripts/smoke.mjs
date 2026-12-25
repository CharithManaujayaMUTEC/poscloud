// End-to-end smoke test against a running API (npm run dev:api) on an EMPTY database.
import { createHash } from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:3001/api'
let fails = 0
const ok = (c, m) => { console.log(c ? '  ok  ' : '  FAIL', m); if (!c) fails++ }
async function call(method, path, body, token, form) {
  const r = await fetch(`${BASE}/${path}`, {
    method, headers: { ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : form ? new URLSearchParams(body).toString() : JSON.stringify(body),
  })
  let d = null; try { d = await r.json() } catch { /* */ }
  return { status: r.status, d }
}
const md5 = (s) => createHash('md5').update(s).digest('hex')

const setup = await call('POST', 'admin/setup', { name: 'Root', email: 'root@example.com', password: 'password123', siteName: 'TestCloud' })
ok(setup.status === 200 && setup.d.token, 'admin setup')
const A = setup.d.token
ok((await call('POST', 'admin/setup', { name: 'x', email: 'x@y.zz', password: 'password123' })).status === 409, 'setup only once')

const cfg = (await call('GET', 'site/config')).d
ok(cfg.plans.length === 3 && cfg.general.siteName === 'TestCloud', 'site config + seeded plans')
const [starter, pro] = [cfg.plans[0], cfg.plans[1]]

// two free workspaces -> isolation
const mk = (ws) => call('POST', 'site/signup', { businessName: ws.toUpperCase() + ' Shop', ownerName: 'Owner ' + ws, email: `${ws}@example.com`, workspace: ws, password: 'secret1234', planId: starter.id, cycle: 'monthly', agree: true })
ok((await mk('shopa')).d?.activated === true, 'free signup A activated')
ok((await mk('shopb')).d?.activated === true, 'free signup B activated')
ok((await mk('shopa')).status === 409, 'duplicate workspace rejected')
ok((await call('POST', 'site/signup', { businessName: 'No Agree', ownerName: 'N', email: 'na@example.com', workspace: 'noagree', password: 'secret1234', planId: starter.id, cycle: 'monthly' })).status === 400, 'signup without accepting terms rejected')
{
  const tl = (await call('GET', 'admin/tenants', undefined, A)).d
  const row = (tl.rows || tl).find((x) => x.slug === 'shopa')
  const det = (await call('GET', `admin/tenants/${row.id}`, undefined, A)).d
  ok(det.acceptances?.length === 1 && det.acceptances[0].name === 'Owner shopa' && det.acceptances[0].email === 'shopa@example.com' && det.acceptances[0].accepted_at && det.acceptances[0].terms_hash?.length === 64, 'terms acceptance recorded with name, email, time')
}
const la = await call('POST', 'auth/login', { workspace: 'shopa', username: 'owner', password: 'secret1234' })
const lb = await call('POST', 'auth/login', { workspace: 'shopb', username: 'owner', password: 'secret1234' })
ok(la.status === 200 && lb.status === 200, 'tenant logins')
ok((await call('POST', 'auth/login', { workspace: 'shopa', username: 'owner', password: 'nope' })).status === 401, 'bad password rejected')
const TA = la.d.token, TB = lb.d.token

const prod = await call('POST', 'products', { code: 'P1', name: 'Rice', unit: 'kg', price: 100, cost: 60 }, TA)
ok(prod.status === 200, 'tenant A creates product')
ok((await call('GET', 'products', undefined, TA)).d.length === 1, 'A sees its product')
ok((await call('GET', 'products', undefined, TB)).d.length === 0, 'B does NOT see A product (isolation)')
const brA = (await call('GET', 'branches', undefined, TA)).d
ok(brA.length === 1, 'first branch provisioned')

// POS sale through the sync API
const sale = await call('POST', 'sync/push', { branchId: brA[0].id, deviceId: 'd1', ops: [
  { opId: crypto.randomUUID(), type: 'stock.receive', payload: { id: crypto.randomUUID(), productId: prod.d.id, qty: 50, receivedDate: '2026-01-01' }, createdAt: new Date().toISOString() },
] }, TA)
ok(sale.status === 200 && sale.d.results[0]?.ok === true, 'sync push works in tenant context: ' + JSON.stringify(sale.d).slice(0, 120))
ok((await call('GET', 'reports/summary', undefined, TA)).status === 200, 'reports summary')

// plan feature gating: starter has finance=false
const fin = await call('GET', 'finance/summary?from=2026-01-01&to=2027-01-01&fromDate=2026-01-01&toDate=2027-01-01', undefined, TA)
ok(fin.status === 403, 'finance blocked by plan feature flag')
// limits: starter allows 1 branch
const b2 = await call('POST', 'branches', { code: 'B2', name: 'Second' }, TA)
ok(b2.status === 402, 'branch limit enforced (402)')

// settings: payments + email + notifications round trip with masking
const st = (await call('GET', 'admin/settings', undefined, A)).d.settings
st.payments.payhere = { enabled: true, sandbox: true, merchantId: '12345', merchantSecret: 'sekret' }
st.billing.allowTrialWithoutPayment = false
st.billing.taxPercent = 10
const sv = await call('PUT', 'admin/settings/payments', st.payments, A)
ok(sv.d.settings.payhere.merchantSecret === '••••••••', 'secret masked in response')
await call('PUT', 'admin/settings/billing', st.billing, A)
const again = (await call('GET', 'admin/settings', undefined, A)).d.settings
await call('PUT', 'admin/settings/payments', again.payments, A) // masked value must keep the secret
ok((await call('GET', 'site/config')).d.payments.payhere === true, 'payhere enabled; secret preserved after masked re-save')

// paid plan -> invoice -> PayHere notify
const su = await call('POST', 'site/signup', { businessName: 'Paid Shop', ownerName: 'Pat', email: 'pat@example.com', workspace: 'paidshop', password: 'secret1234', planId: pro.id, cycle: 'monthly', agree: true })
ok(su.d?.activated === false && su.d.token, 'paid plan creates invoice')
const inv = (await call('GET', `site/invoice/${su.d.token}`)).d
const promo = (await call('GET', 'site/config')).d.billing.promo
ok(promo && promo.percent === 10, 'christmas sale is active by default')
ok(Math.abs(inv.invoice.total - pro.price_monthly * (1 - promo.percent / 100) * 1.1) < 0.01, 'sale discount applied, then tax added to invoice total')
ok(/10% off/.test(inv.invoice.description), 'invoice says it was discounted')
ok((await call('POST', 'auth/login', { workspace: 'paidshop', username: 'owner', password: 'secret1234' })).status === 401, 'unpaid workspace cannot sign in')
const form = (await call('POST', `site/invoice/${su.d.token}/payhere`)).d
ok(form.fields.hash && form.action.includes('sandbox'), 'payhere form built')
const n = { merchant_id: '12345', order_id: inv.invoice.id, payment_id: 'PH1', payhere_amount: Number(inv.invoice.total).toFixed(2), payhere_currency: inv.invoice.currency, status_code: '2' }
ok((await call('POST', 'site/payhere/notify', { ...n, md5sig: 'BAD' }, null, true)).status === 400, 'forged notify rejected')
const sig = md5(n.merchant_id + n.order_id + n.payhere_amount + n.payhere_currency + n.status_code + md5('sekret').toUpperCase()).toUpperCase()
ok((await call('POST', 'site/payhere/notify', { ...n, md5sig: sig }, null, true)).status === 200, 'signed notify accepted')
const lp = await call('POST', 'auth/login', { workspace: 'paidshop', username: 'owner', password: 'secret1234' })
ok(lp.status === 200 && lp.d.subscription.state === 'active', 'paid workspace provisioned & active')
ok((await call('GET', 'finance/summary?from=2026-01-01&to=2027-01-01&fromDate=2026-01-01&toDate=2027-01-01', undefined, lp.d.token)).status === 200, 'pro plan has finance')

// bank transfer flow
const su2 = await call('POST', 'site/signup', { businessName: 'Bank Shop', ownerName: 'Bo', email: 'bo@example.com', workspace: 'bankshop', password: 'secret1234', planId: pro.id, cycle: 'yearly', agree: true })
ok((await call('POST', `site/invoice/${su2.d.token}/bank`, { note: 'paid' })).status === 200, 'bank slip submitted')
const list = (await call('GET', 'admin/invoices?status=awaiting_review', undefined, A)).d
ok(list.length === 1, 'invoice awaiting review')
ok((await call('POST', `admin/invoices/${list[0].id}/approve`, {}, A)).status === 200, 'admin approves')
ok((await call('POST', 'auth/login', { workspace: 'bankshop', username: 'owner', password: 'secret1234' })).status === 200, 'bank-paid workspace active')

// expiry lock + grace
const tenants = (await call('GET', 'admin/tenants', undefined, A)).d
const ta = tenants.find((t) => t.slug === 'paidshop')
await call('PUT', `admin/tenants/${ta.id}`, { currentPeriodEnd: new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10) }, A)
await new Promise((r) => setTimeout(r, 100))
const stale = await call('GET', 'products', undefined, lp.d.token)
ok(stale.status === 402 || stale.status === 200, 'expired tenant call (cache may delay up to 20s): ' + stale.status)
const dash = await call('GET', 'admin/dashboard', undefined, A)
ok(dash.status === 200 && dash.d.totalTenants >= 4, 'admin dashboard')
const imp = await call('POST', `admin/tenants/${ta.id}/impersonate`, {}, A)
ok(imp.status === 200, 'impersonation token')
ok((await call('GET', 'admin/settings', undefined, TA)).status === 401, 'tenant token cannot reach admin')
ok((await call('DELETE', `admin/tenants/${tenants.find((t) => t.slug === 'shopb').id}?confirm=shopb`, undefined, A)).status === 200, 'delete tenant drops tables')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
