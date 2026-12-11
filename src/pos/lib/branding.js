import { useEffect, useState } from 'react'
import { api } from './api.js'

// Per-business branding (logo, colour, background, receipt design). Cached on the device so it also
// applies offline; refreshed from the server whenever the POS is online.
export const DEFAULT_BRANDING = {
  name: '', tagline: '', logo: '', address: '', phone: '', email: '', website: '', taxId: '',
  color: '#2f8a4f',
  background: { mode: 'pattern', color: '#f8f4ec', image: '' },
  receipt: { paper: '80', showLogo: true, showName: true, showTagline: false, showBranch: true, showAddress: true, showPhone: true, showEmail: false, showTaxId: false, showCashier: true, header: '', footer: 'Thank you! Come again.' },
  documents: { note: '' },
}
const key = () => 'pos.branding.' + (localStorage.getItem('pos.tenant') || 'default')
const merge = (b) => ({ ...DEFAULT_BRANDING, ...b, background: { ...DEFAULT_BRANDING.background, ...b?.background }, receipt: { ...DEFAULT_BRANDING.receipt, ...b?.receipt }, documents: { ...DEFAULT_BRANDING.documents, ...b?.documents } })

let current = (() => { try { return merge(JSON.parse(localStorage.getItem(key()))) } catch { return merge({}) } })()
const subs = new Set()

const mix = (hex, to, t) => {
  const c = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16)
  const m = (i) => Math.round(c(hex, i) + (c(to, i) - c(hex, i)) * t).toString(16).padStart(2, '0')
  return `#${m(0)}${m(1)}${m(2)}`
}
export function applyBranding(b) {
  const r = document.documentElement.style
  const base = /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#2f8a4f'
  const W = '#ffffff', K = '#000000'
  const pal = { 50: mix(base, W, .9), 100: mix(base, W, .8), 200: mix(base, W, .6), 300: mix(base, W, .4), 400: mix(base, W, .2), 500: base, 600: mix(base, K, .15), 700: mix(base, K, .3), 800: mix(base, K, .42), 900: mix(base, K, .58) }
  for (const [k, v] of Object.entries(pal)) r.setProperty(`--brand-${k}`, v)
  const bg = b.background
  let main = ''
  if (bg.mode === 'plain') main = '#ffffff'
  else if (bg.mode === 'color') main = bg.color
  else if (bg.mode === 'image' && bg.image) main = `linear-gradient(rgba(255,255,255,.78), rgba(255,255,255,.78)), url('${bg.image}') center / cover fixed`
  if (main) r.setProperty('--main-bg', main); else r.removeProperty('--main-bg')
  r.setProperty('--paper', b.receipt.paper === '58' ? '48mm' : '72mm')
  r.setProperty('--paper-screen', b.receipt.paper === '58' ? '230px' : '300px')
}

function set(b) {
  current = merge(b)
  try { localStorage.setItem(key(), JSON.stringify(current)) } catch { /* storage full */ }
  applyBranding(current)
  subs.forEach((f) => f(current))
}
export const getBranding = () => current
export const saveBrandingLocal = set
export async function refreshBranding() {
  try { set(await api.get('branding')) } catch { /* offline: keep the cached copy */ }
}
export function useBranding() {
  const [b, setB] = useState(current)
  useEffect(() => { subs.add(setB); setB(current); return () => subs.delete(setB) }, [])
  return b
}
applyBranding(current)
