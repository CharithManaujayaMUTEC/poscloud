import { createContext, useContext, useEffect, useState } from 'react'
import { publicApi } from '../shared/http.js'
import { initPixel } from './track.js'

const Ctx = createContext(null)
export const useSite = () => useContext(Ctx)

function shade(hex, amt) {
  const n = parseInt(hex.replace('#', ''), 16)
  const c = (v) => Math.max(0, Math.min(255, v + amt))
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, '0')).join('')
}

// The website is English only: drop any text in Sinhala/Tamil script that was saved in admin, and use New Year wording for the sale.
const NON_LATIN = /[\u0B80-\u0BFF\u0D80-\u0DFF]/
const clean = (v) => {
  if (Array.isArray(v)) return v.filter((x) => !(typeof x === 'string' && NON_LATIN.test(x))).map(clean)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)]))
  if (typeof v === 'string' && NON_LATIN.test(v)) return v.replace(/[\s·|/,-]*[\u0B80-\u0BFF\u0D80-\u0DFF][\u0B80-\u0BFF\u0D80-\u0DFF\s]*/g, '').trim()
  return v
}
const prep = (c) => {
  const x = clean(c)
  if (x.billing?.promo?.label) x.billing.promo.label = x.billing.promo.label.replace(/christmas/i, 'New Year')
  return x
}

export function SiteProvider({ children }) {
  const [cfg, setCfg] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { publicApi.get('site/config').then((c) => setCfg(prep(c))).catch((e) => setError(e.message)) }, [])
  useEffect(() => {
    if (!cfg) return
    const g = cfg.general
    initPixel(g.metaPixelId)
    const root = document.documentElement.style
    const p = /^#[0-9a-f]{6}$/i.test(g.primaryColor) ? g.primaryColor : '#6d3ff2'
    const d = /^#[0-9a-f]{6}$/i.test(g.darkColor) ? g.darkColor : '#0f0e24'
    root.setProperty('--brand', p); root.setProperty('--brand-d', shade(p, -28)); root.setProperty('--brand-l', shade(p, 150) + '')
    root.setProperty('--dark', d)
    if (!location.pathname.startsWith('/admin')) document.title = cfg.site.seo.title || g.siteName
  }, [cfg])
  return <Ctx.Provider value={{ cfg, error }}>{children}</Ctx.Provider>
}
