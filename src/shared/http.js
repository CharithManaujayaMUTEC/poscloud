// Tiny fetch wrapper shared by the marketing site and the admin dashboard.
export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data }
}
export function makeHttp(getToken, onUnauthorized) {
  async function request(method, path, body) {
    const headers = { 'Content-Type': 'application/json' }
    const t = getToken && getToken()
    if (t) headers.Authorization = `Bearer ${t}`
    let res
    try {
      res = await fetch(`/api/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' })
    } catch { throw new ApiError('Cannot reach the server. Check your connection.', 0) }
    let data = null
    try { data = await res.json() } catch { /* empty */ }
    if (!res.ok) {
      if (res.status === 401 && t && onUnauthorized) onUnauthorized()
      throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data)
    }
    return data
  }
  return {
    get: (p) => request('GET', p), post: (p, b) => request('POST', p, b ?? {}),
    put: (p, b) => request('PUT', p, b ?? {}), del: (p) => request('DELETE', p),
  }
}
export const publicApi = makeHttp(null)
export const money = (symbol, n) => `${symbol || ''} ${Number(n || 0).toLocaleString('en-LK', { maximumFractionDigits: 2 })}`.trim()
export const fileToDataUrl = (file, maxSide = 0, quality = 0.85, keepAlpha = false) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onerror = () => reject(new Error('Could not read the file'))
  r.onload = () => {
    if (!maxSide || !file.type.startsWith('image/') || file.type === 'image/svg+xml') return resolve(r.result)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, maxSide / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      // JPEG has no transparency (it turns transparent areas black), so logos stay PNG.
      resolve(keepAlpha && /png|webp|gif/.test(file.type) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => reject(new Error('Not a valid image'))
    img.src = r.result
  }
  r.readAsDataURL(file)
})
