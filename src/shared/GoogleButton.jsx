import { useEffect, useRef, useState } from 'react'

// Google Identity Services button. Renders nothing unless Google sign-in is enabled in the admin settings.
let loader
const loadGsi = () => loader || (loader = new Promise((resolve, reject) => {
  if (window.google?.accounts?.id) return resolve()
  const s = document.createElement('script')
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true
  s.onload = resolve; s.onerror = () => { loader = null; reject(new Error('load')) }
  document.head.appendChild(s)
}))

export default function GoogleButton({ clientId, onCredential, text = 'signin_with', width = 320 }) {
  const box = useRef(null)
  const cb = useRef(onCredential)
  cb.current = onCredential
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!clientId) return
    let dead = false
    loadGsi().then(() => {
      if (dead || !box.current) return
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential) })
      window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text, shape: 'pill', width })
    }).catch(() => setFailed(true))
    return () => { dead = true }
  }, [clientId, text, width])
  if (!clientId) return null
  if (failed) return <small style={{ color: '#888' }}>Google sign-in is unavailable (offline?).</small>
  return <div ref={box} style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }} />
}

export const OrDivider = () => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0', color: '#999', fontSize: 12 }}>
    <i style={{ flex: 1, height: 1, background: '#e3e3ea' }} />or<i style={{ flex: 1, height: 1, background: '#e3e3ea' }} />
  </div>
)
