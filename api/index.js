import { ensurePlatformSchema, ensureTenantSchema, runInTenant, rawQuery } from './_lib/db.js'
import { HttpError, verifyToken, loadUser, requirePerm } from './_lib/auth.js'
import { routes } from './_lib/router.js'
import { clientIp } from './_lib/audit.js'
import { getTenant, subscriptionState } from './_lib/billing.js'
import './routes/site.js'
import './routes/admin.js'
import './routes/pos.js'

routes.push({ method: 'GET', re: /^health$/, keys: [], opts: { public: true }, fn: async () => ({ ok: true, time: new Date().toISOString() }) })

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '')
    const method = req.method
    const q = Object.fromEntries(url.searchParams)

    let match, params = {}, pathMatched = false
    for (const r of routes) {
      const m = r.re.exec(path)
      if (!m) continue
      pathMatched = true
      if (r.method !== method) continue
      match = r
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])))
      break
    }
    if (!match) throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'Method not allowed' : 'Not found')

    let body = req.body && typeof req.body === 'object' ? req.body : {}
    if (typeof req.body === 'string') body = Object.fromEntries(new URLSearchParams(req.body))
    const ctx = { req, params, query: q, body, user: null }
    const o = match.opts
    let run = () => match.fn(ctx)

    await ensurePlatformSchema()
    if (!o.public) {
      const payload = await verifyToken(req)
      if (o.scope === 'admin') {
        if (payload.k !== 'admin') throw new HttpError(401, 'Not signed in')
        const a = (await rawQuery('SELECT * FROM admins WHERE id = $1', [payload.aid])).rows[0]
        if (!a || !a.active) throw new HttpError(401, 'Account disabled')
        if (o.owner && a.role !== 'owner') throw new HttpError(403, 'Only the platform owner can do that')
        ctx.admin = { ...a, ip: clientIp(req) }
      } else {
        if (!payload.tid) throw new HttpError(401, 'Not signed in')
        const tenant = await getTenant(payload.tid)
        if (!tenant) throw new HttpError(401, 'Business not found')
        const sub = await subscriptionState(tenant.t, tenant.plan)
        // A lapsed business may still sign in and reach the billing screens, nothing else.
        if (sub.state === 'suspended') throw new HttpError(403, sub.message, { code: 'subscription_blocked', subscription: sub })
        if (sub.blocked && !o.exempt) throw new HttpError(402, sub.message, { code: 'subscription_blocked', subscription: sub })
        Object.assign(ctx, { tenant, sub })
        const prefix = tenant.t.prefix
        run = () => runInTenant(prefix, async () => {
          await ensureTenantSchema(prefix)
          const user = await loadUser(payload.uid, tenant.plan)
          if (!user || !user.active) throw new HttpError(401, 'Account disabled')
          user.ip = clientIp(req)
          user.tenantId = tenant.t.id
          ctx.user = user
          if (o.perm) requirePerm(user, ...[].concat(o.perm))
          return match.fn(ctx)
        })
      }
    }
    const out = await run()
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).json(out)
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message, ...(e.extra || {}) })
    console.error(e)
    res.status(500).json({ error: 'Server error' })
  }
}
