// Meta Pixel. The ID is configured in admin > Settings > General; nothing runs without it, and never on /admin.
let ready = false
const ok = () => ready && typeof window.fbq === 'function'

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
export function trackPage() { if (ok()) window.fbq('track', 'PageView') }
export function track(event, data) { if (ok()) window.fbq('track', event, data || {}) }

// Fire an event once per key in this browser (refreshing a page must not count twice).
export function trackOnce(key, event, data) {
  try {
    if (localStorage.getItem('pc_t_' + key)) return
    if (!ok()) return
    localStorage.setItem('pc_t_' + key, '1')
  } catch { /* storage blocked: fall through and track */ }
  track(event, data)
}
export const flag = (k, v) => { try { v === undefined ? localStorage.getItem('pc_f_' + k) : localStorage.setItem('pc_f_' + k, v) } catch { /* ignore */ } }
export const flagged = (k) => { try { return !!localStorage.getItem('pc_f_' + k) } catch { return false } }
