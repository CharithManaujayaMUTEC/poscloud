// Meta Pixel. The ID is configured in admin > Settings > General; nothing runs without it, and never on /admin.
let ready = false
const ok = () => ready && typeof window.fbq === 'function'

// ---- First-party analytics (shown in admin > Traffic). No cookies, no IP stored; ids live in this browser only. ----
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now())
const store = (st, k, v) => { try { if (v === undefined) return st.getItem(k); st.setItem(k, v) } catch { return null } }
const ids = () => {
  let vid = store(localStorage, 'pc_vid'); if (!vid) { vid = rid(); store(localStorage, 'pc_vid', vid) }
  let sid = store(sessionStorage, 'pc_sid'); if (!sid) { sid = rid(); store(sessionStorage, 'pc_sid', sid) }
  return { vid, sid }
}
// Where the visitor came from: ad parameters win, otherwise remember the first referrer.
function attribution() {
  const q = new URLSearchParams(location.search)
  const cur = { us: q.get('utm_source'), um: q.get('utm_medium'), uc: q.get('utm_campaign'), ut: q.get('utm_content'), fb: q.get('fbclid') ? 1 : 0 }
  let saved = {}
  try { saved = JSON.parse(store(localStorage, 'pc_at') || '{}') } catch { saved = {} }
  if (cur.us || cur.uc || cur.fb) { saved = { ...cur, ref: saved.ref }; }
  if (saved.ref === undefined) { let h = ''; try { h = document.referrer ? new URL(document.referrer).hostname : '' } catch { h = '' } saved.ref = h && h !== location.hostname ? h : '' }
  store(localStorage, 'pc_at', JSON.stringify(saved))
  return saved
}
const cleanPath = (p) => p.replace(/^\/checkout\/.*/, '/checkout').slice(0, 120)
export function hit(type, extra) {
  if (location.pathname.startsWith('/admin')) return
  try {
    const body = JSON.stringify({ type, path: cleanPath(location.pathname), ...ids(), ...attribution(), ...(extra || {}) })
    fetch('/api/site/collect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
  } catch { /* analytics must never break the site */ }
}
const PIXEL_TO_HIT = { CompleteRegistration: 'signup', InitiateCheckout: 'checkout', AddPaymentInfo: 'payment_info', Purchase: 'purchase' }
let clicksOn = false
export function initClicks() {
  if (clicksOn) return; clicksOn = true
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('a,button,[data-track]')
    if (!el) return
    const label = (el.getAttribute('data-track') || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)
    if (label) hit('click', { label })
  }, true)
}

// Engagement on the home page: which sections people actually reach and how long they stay (shown in admin > Traffic).
const SECTIONS = [['.proof', 'Trust cards'], ['.pain', 'Still writing in a book?'], ['.photos', 'Photos'], ['.sizes', 'Any business'], ['#nodev', 'Live in minutes'], ['#pricing', 'Pricing'], ['#features', 'Features'], ['.gains', 'Benefits'], ['#faq', 'FAQ'], ['.lead', 'Free demo form'], ['.cta', 'Final call to action']]
export const ENGAGE_ORDER = ['Stayed 5s', 'Stayed 15s', 'Stayed 30s', ...SECTIONS.map((s) => s[1])]
export function trackEngagement() {
  if (location.pathname !== '/') return () => {}
  const sent = new Set(); const stops = []
  const once = (type, label) => { if (sent.has(label)) return; sent.add(label); hit(type, { label }) }
  const t0 = Date.now(); let seen = 0
  const timer = setInterval(() => {
    if (!document.hidden) seen += 1
    for (const s of [5, 15, 30]) if (seen >= s) once('time', `Stayed ${s}s`)
    if (seen >= 30) clearInterval(timer)
  }, 1000)
  stops.push(() => clearInterval(timer))
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) { once('scroll', e.target.dataset.sec); io.unobserve(e.target) } }), { threshold: 0.25 })
    for (const [sel, name] of SECTIONS) { const el = document.querySelector(sel); if (el) { el.dataset.sec = name; io.observe(el) } }
    stops.push(() => io.disconnect())
  }
  void t0
  return () => stops.forEach((f) => f())
}

export function initPixel(id) {
  if (ready || !/^\d{5,20}$/.test(String(id || '')) || location.pathname.startsWith('/admin')) return
  if (!window.fbq) {
    const n = (window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) })
    if (!window._fbq) window._fbq = n
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = []
    const s = document.createElement('script'); s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js'
    document.head.appendChild(s)
  }
  window.fbq('init', String(id))
  ready = true
  window.fbq('track', 'PageView')
}

export function trackPage() { hit('pageview'); if (ok()) window.fbq('track', 'PageView') }
export function track(event, data) {
  if (PIXEL_TO_HIT[event]) hit(PIXEL_TO_HIT[event], { value: data && data.value, label: data && data.content_name })
  if (ok()) window.fbq('track', event, data || {})
}

// Fire an event once per key in this browser (refreshing a page must not count twice).
export function trackOnce(key, event, data) {
  try {
    if (localStorage.getItem('pc_t_' + key)) return
    localStorage.setItem('pc_t_' + key, '1')
  } catch { /* storage blocked: fall through and track */ }
  track(event, data)
}
export const flag = (k, v) => { try { v === undefined ? localStorage.getItem('pc_f_' + k) : localStorage.setItem('pc_f_' + k, v) } catch { /* ignore */ } }
export const flagged = (k) => { try { return !!localStorage.getItem('pc_f_' + k) } catch { return false } }
