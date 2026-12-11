import { useEffect, useState } from 'react'
import { api, NetworkError } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { Field, Banner } from '../components/ui.jsx'
import { BrandMark } from '../components/Layout.jsx'
import Icon from '../components/Icon.jsx'
import GoogleButton, { OrDivider } from '../../shared/GoogleButton.jsx'

export default function Login() {
  const { saveSession } = useAuth()
  const [f, setF] = useState({ workspace: localStorage.getItem('pos.workspace') || '', username: '', password: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [site, setSite] = useState({ siteName: 'POS' })
  const [gid, setGid] = useState('')
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => {
    api.get('site/config', { auth: false }).then((c) => { setSite(c.general); setGid(c.google?.clientId || '') }).catch(() => {})
  }, [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const res = await api.post('auth/login', f, { auth: false })
      localStorage.setItem('pos.workspace', f.workspace.trim().toLowerCase())
      saveSession(res.token, res.user, { subscription: res.subscription, business: res.business })
    } catch (e2) {
      setErr(e2 instanceof NetworkError ? 'No connection. The first sign-in on a device needs internet.' : e2.message)
    } finally {
      setBusy(false)
    }
  }

  async function viaGoogle(credential) {
    setErr('')
    try {
      const res = await api.post('auth/google', { credential, workspace: f.workspace }, { auth: false })
      localStorage.setItem('pos.workspace', res.business.workspace)
      saveSession(res.token, res.user, { subscription: res.subscription, business: res.business })
    } catch (e2) {
      setErr(e2 instanceof NetworkError ? 'No connection. The first sign-in on a device needs internet.' : e2.message)
    }
  }

  return (
    <div className="login-wrap">
      <section className="login-hero">
        <div className="brand big"><BrandMark />{site.siteName}</div>
        <div>
          <h2>Welcome back to your shop.</h2>
          <p>Sell by weight or piece, scan barcodes, track stock and profit across all your branches - even when the internet drops.</p>
          <div className="hero-badges">
            <span><Icon name="wifioff" size={15} /> Works offline</span>
            <span><Icon name="barcode" size={15} /> Barcode ready</span>
            <span><Icon name="store" size={15} /> Multi-branch</span>
            <span><Icon name="trend" size={15} /> Profit insights</span>
          </div>
        </div>
        <small style={{ opacity: .7 }}><a href="/" style={{ color: 'inherit' }}>← Back to {site.siteName}</a></small>
      </section>

      <section className="login-side">
        <form className="card pad login" onSubmit={submit}>
          <h2>Sign in</h2>
          <p className="muted">Enter your workspace code, then your username and password.</p>
          <Field label="Workspace code" hint="The code you chose when you registered"><input required autoFocus autoCapitalize="none" value={f.workspace} onChange={up('workspace')} /></Field>
          <Field label="Username" hint="The business owner's username is “owner”"><input required autoCapitalize="none" value={f.username} onChange={up('username')} /></Field>
          <Field label="Password"><input required type="password" value={f.password} onChange={up('password')} /></Field>
          {err && <Banner kind="bad">{err}</Banner>}
          <button className="btn primary block lg" disabled={busy}>{busy ? 'Please wait…' : 'Sign in'}</button>
          {gid && <><OrDivider /><GoogleButton clientId={gid} onCredential={viaGoogle} /><p className="muted sm center" style={{ margin: '8px 0 0' }}>Business owners: use the Google account you registered with.</p></>}
          <p className="muted sm center" style={{ marginTop: 14 }}>New here? <a href="/signup">Create a workspace</a></p>
        </form>
      </section>
    </div>
  )
}
