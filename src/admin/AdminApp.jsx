import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import './admin.css'
import { makeHttp, publicApi } from '../shared/http.js'
import { useSite } from '../site/SiteContext.jsx'
import Icon from '../pos/components/Icon.jsx'
import { Alert, Field, fmtDT } from './ui.jsx'
import Dashboard from './Dashboard.jsx'
import Traffic from './Traffic.jsx'
import { Businesses, BusinessDetail } from './Businesses.jsx'
import { Plans, Invoices, Messages, Staff, Logs } from './Pages.jsx'
import Settings from './Settings.jsx'
import GoogleButton, { OrDivider } from '../shared/GoogleButton.jsx'

const Ctx = createContext(null)
export const useAdmin = () => useContext(Ctx)

const KEY = 'admin.token'

function AuthScreen({ needsSetup, onDone }) {
  const [gid, setGid] = useState('')
  useEffect(() => { publicApi.get('site/config').then((c) => setGid(c.google?.clientId || '')).catch(() => {}) }, [])
  async function viaGoogle(credential) {
    setErr('')
    try { const r = await publicApi.post('admin/auth/google', { credential }); localStorage.setItem(KEY, r.token); onDone(r.admin) } catch (x) { setErr(x.message) }
  }
  const [f, setF] = useState({ name: '', email: '', password: '', siteName: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const r = await publicApi.post(needsSetup ? 'admin/setup' : 'admin/auth/login', f)
      localStorage.setItem(KEY, r.token); onDone(r.admin)
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="adm"><div className="a-login"><form onSubmit={submit}>
      <h1>{needsSetup ? 'Set up your platform' : 'Admin sign in'}</h1>
      <p className="muted">{needsSetup ? 'Create the first administrator. Payments, email, plans and the website are all configured from inside the dashboard afterwards.' : 'Manage businesses, plans and payments.'}</p>
      {needsSetup && <><Field label="Your name"><input required value={f.name} onChange={up('name')} /></Field><Field label="Product / site name"><input value={f.siteName} onChange={up('siteName')} placeholder="PosCloud" /></Field></>}
      <Field label="Email"><input required type="email" value={f.email} onChange={up('email')} autoFocus /></Field>
      <Field label="Password" hint={needsSetup ? 'At least 8 characters' : undefined}><input required type="password" minLength={needsSetup ? 8 : 1} value={f.password} onChange={up('password')} /></Field>
      <Alert kind="bad">{err}</Alert>
      <button className="a-btn pri" style={{ width: '100%' }} disabled={busy}>{busy ? 'Please wait…' : needsSetup ? 'Create & continue' : 'Sign in'}</button>
      {!needsSetup && gid && <><OrDivider /><GoogleButton clientId={gid} onCredential={viaGoogle} /></>}
      <p className="sm muted" style={{ textAlign: 'center' }}><a href="/">← Back to website</a></p>
    </form></div></div>
  )
}

function Bell({ api }) {
  const [d, setD] = useState({ items: [], unread: 0, awaitingReview: 0 })
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const load = useCallback(() => api.get('admin/notifications').then(setD).catch(() => {}), [api])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  const go = async (n) => { await api.post('admin/notifications/read', { id: n.id }); setOpen(false); load(); if (n.link) nav(n.link) }
  return (
    <>
      <button className="a-bell" onClick={() => { setOpen(!open); load() }} aria-label="Notifications"><Icon name="bell" size={19} />{d.unread > 0 && <b>{d.unread}</b>}</button>
      {open && (
        <div className="a-pop">
          <div className="it" style={{ display: 'flex', justifyContent: 'space-between' }}><b>Notifications</b>{d.unread > 0 && <a href="#read" onClick={async (e) => { e.preventDefault(); await api.post('admin/notifications/read', {}); load() }}>Mark all read</a>}</div>
          {d.items.map((n) => <a key={n.id} href="#n" className={`it ${n.is_read ? '' : 'unread'}`} onClick={(e) => { e.preventDefault(); go(n) }}><b>{n.title}</b><small>{fmtDT(n.created_at)}</small></a>)}
          {!d.items.length && <div className="it muted">Nothing yet.</div>}
        </div>
      )}
    </>
  )
}

const NAV = [
  ['/admin', 'Dashboard', 'chart', true], ['/admin/traffic', 'Traffic & marketing', 'chart'], ['/admin/businesses', 'Businesses', 'store'], ['/admin/invoices', 'Payments', 'card'],
  ['/admin/plans', 'Plans & pricing', 'tag', false, true], ['/admin/messages', 'Messages', 'receipt'],
  ['/admin/settings', 'Settings', 'shield', false, true], ['/admin/staff', 'Admin users', 'users', false, true], ['/admin/logs', 'Activity', 'log'],
]

export default function AdminApp() {
  const { cfg } = useSite()
  const [admin, setAdmin] = useState(undefined)
  const [needsSetup, setNeedsSetup] = useState(null)
  const [open, setOpen] = useState(false)
  const [counts, setCounts] = useState({ awaiting: 0 })
  const loc = useLocation()
  const logout = useCallback(() => { localStorage.removeItem(KEY); setAdmin(null) }, [])
  const api = makeHttp(() => localStorage.getItem(KEY), logout)

  useEffect(() => { document.title = `Admin · ${cfg?.general.siteName || ''}` }, [cfg])
  useEffect(() => {
    if (!localStorage.getItem(KEY)) { setAdmin(null); return }
    api.get('admin/auth/me').then((r) => setAdmin(r.admin)).catch(() => setAdmin(null))
  }, [])
  useEffect(() => {
    if (admin === null) publicApi.get('admin/setup/status').then((r) => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false))
  }, [admin])
  useEffect(() => { setOpen(false) }, [loc.pathname])
  useEffect(() => {
    if (!admin) return
    const f = () => api.get('admin/notifications').then((d) => setCounts({ awaiting: d.awaitingReview })).catch(() => {})
    f(); const t = setInterval(f, 30000); return () => clearInterval(t)
  }, [admin])

  if (admin === undefined || (admin === null && needsSetup === null)) return <div className="adm"><div style={{ padding: 40 }}>Loading…</div></div>
  if (!admin) return <AuthScreen needsSetup={needsSetup} onDone={setAdmin} />

  const isOwner = admin.role === 'owner'
  return (
    <Ctx.Provider value={{ api, admin, isOwner, logout }}>
      <div className="adm">
        <aside className={`a-side ${open ? 'open' : ''}`}>
          <div className="a-brand"><i style={{ background: '#fff', padding: 4 }}><img src="/mark.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></i>{cfg?.general.siteName || 'Admin'}</div>
          <nav className="a-nav">
            {NAV.filter((n) => !n[4] || isOwner).map(([to, label, icon, end]) => (
              <NavLink key={to} to={to} end={!!end} className={({ isActive }) => (isActive ? 'on' : '')}>
                <Icon name={icon} size={18} />{label}{to === '/admin/invoices' && counts.awaiting > 0 && <span className="cnt">{counts.awaiting}</span>}
              </NavLink>
            ))}
            <div className="grp">Links</div>
            <a href="/" target="_blank" rel="noreferrer"><Icon name="grid" size={18} />View website</a>
            <a href="/app/" target="_blank" rel="noreferrer"><Icon name="cart" size={18} />Open POS login</a>
          </nav>
          <div className="a-user"><div><b>{admin.name}</b><small>{admin.role}</small></div><button onClick={logout} title="Sign out"><Icon name="logout" size={18} /></button></div>
        </aside>
        <div className="a-main">
          <div className="a-top"><button className="a-menu" onClick={() => setOpen(!open)}>☰</button><div className="grow" /><Bell api={api} /></div>
          <div className="a-content">
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="traffic" element={<Traffic />} />
              <Route path="businesses" element={<Businesses />} />
              <Route path="businesses/:id" element={<BusinessDetail />} />
              <Route path="invoices" element={<Invoices />} />
              <Route path="plans" element={isOwner ? <Plans /> : <Navigate to="/admin" replace />} />
              <Route path="messages" element={<Messages />} />
              <Route path="settings" element={isOwner ? <Settings /> : <Navigate to="/admin" replace />} />
              <Route path="staff" element={isOwner ? <Staff /> : <Navigate to="/admin" replace />} />
              <Route path="logs" element={<Logs />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </div>
        </div>
      </div>
    </Ctx.Provider>
  )
}
