import { HttpError } from './auth.js'
import { isDup } from './db.js'
import { audit } from './audit.js'

export const routes = []
// route(method, pattern, opts, fn). opts: { public, perm, scope: 'tenant'|'admin'|'site', owner, exempt }
export const route = (method, pattern, opts, fn) => {
  if (typeof opts === 'function') [fn, opts] = [opts, {}]
  const keys = []
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$')
  routes.push({ method, re, keys, opts, fn })
}

export const need = (v, msg) => {
  if (v === undefined || v === null || String(v).trim() === '') throw new HttpError(400, msg)
  return typeof v === 'string' ? v.trim() : v
}
export const num = (v, msg, { min = 0 } = {}) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n < min) throw new HttpError(400, msg)
  return n
}
export const nullable = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim())
export const dup = (e, msg) => {
  if (isDup(e)) throw new HttpError(409, msg)
  if (e?.code === 'ER_NO_REFERENCED_ROW_2') throw new HttpError(400, 'Invalid role, branch or category selected')
  throw e
}
export const log = (user, e) => audit(null, user, e).catch((err) => console.error('audit failed', err.message))
export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || ''))
