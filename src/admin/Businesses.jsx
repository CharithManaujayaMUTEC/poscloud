import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAdmin } from './AdminApp.jsx'
import { useSite } from '../site/SiteContext.jsx'
import { Head, Pill, Alert, Field, Modal, fmtDate, fmtDT } from './ui.jsx'
import { money } from '../shared/http.js'

// Opens the client's POS as its owner in a new tab. The tab is opened first so popup blockers allow it.
async function openClientPos(api, id, onError) {
  const w = window.open('', '_blank')
  try {
    const r = await api.post(`admin/tenants/${id}/impersonate`)
    const url = `/app/#imp=${r.token}`
    if (w) w.location.href = url; else window.location.href = url
  } catch (e) { w?.close(); onError(e.message) }
}

const STATUSES = ['pending', 'trial', 'active', 'suspended', 'cancelled']

function NewBusiness({ plans, onClose, onDone }) {
  const { api } = useAdmin()
  const [f, setF] = useState({ businessName: '', ownerName: '', email: '', phone: '', workspace: '', password: '', planId: plans[0]?.id || '', months: 1, notes: '' })
  const [err, setErr] = useState('')
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })
  async function save(e) {
    e.preventDefault()
    try { const r = await api.post('admin/tenants', f); onDone(r.id) } catch (x) { setErr(x.message) }
  }
  return (
    <Modal title="Add a business manually" onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted sm">Creates and activates the workspace immediately (no payment). The owner signs in with username “owner”.</p>
        <div className="a-row2"><Field label="Business name"><input required value={f.businessName} onChange={up('businessName')} /></Field><Field label="Owner name"><input required value={f.ownerName} onChange={up('ownerName')} /></Field></div>
        <div className="a-row2"><Field label="Email"><input required type="email" value={f.email} onChange={up('email')} /></Field><Field label="Phone"><input value={f.phone} onChange={up('phone')} /></Field></div>
        <div className="a-row2"><Field label="Workspace code"><input required value={f.workspace} onChange={(e) => setF({ ...f, workspace: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></Field><Field label="Owner password"><input required minLength={8} value={f.password} onChange={up('password')} /></Field></div>
        <div className="a-row2"><Field label="Plan"><select value={f.planId} onChange={up('planId')}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label="Months of access" hint="0 = no expiry"><input type="number" min="0" value={f.months} onChange={up('months')} /></Field></div>
        <Field label="Notes"><textarea rows={2} value={f.notes} onChange={up('notes')} /></Field>
        <Alert kind="bad">{err}</Alert>
        <button className="a-btn pri">Create business</button>
      </form>
    </Modal>
  )
}

export function Businesses() {
  const { api } = useAdmin()
  const nav = useNavigate()
  const [rows, setRows] = useState(null)
  const [plans, setPlans] = useState([])
  const [f, setF] = useState({ q: '', status: '', plan: '' })
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  async function quickTest() {
    setErr(''); setInfo('')
    try {
      const ps = plans.length ? plans : await api.get('admin/plans')
      const plan = ps.find((p) => p.price_monthly > 0) || ps[0]
      if (!plan) return setErr('Create a plan first')
      const n = Math.random().toString(36).slice(2, 6)
      const body = { businessName: `Test Shop ${n}`, ownerName: 'Test Owner', email: `test-${n}@example.com`, phone: '', workspace: `test-${n}`, password: `Test-${Math.random().toString(36).slice(2, 10)}`, planId: plan.id, months: 12, notes: 'Created by admin for testing' }
      const r = await api.post('admin/tenants', body)
      setInfo(`Test business created. Workspace: ${body.workspace} · username: owner · password: ${body.password}`)
      load()
      openClientPos(api, r.id, setErr)
    } catch (e) { setErr(e.message) }
  }
  const load = () => api.get(`admin/tenants?q=${encodeURIComponent(f.q)}&status=${f.status}&plan=${f.plan}`).then(setRows).catch((e) => setErr(e.message))
  useEffect(() => { api.get('admin/plans').then(setPlans).catch(() => {}) }, [])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [f])
  return (
    <>
      <Head title="Businesses" sub="Every shop that uses your POS"><button className="a-btn" onClick={quickTest}>Create test business &amp; open</button> <button className="a-btn pri" onClick={() => setAdding(true)}>+ Add business</button></Head>
      <Alert kind="bad">{err}</Alert>
      {info && <Alert kind="ok">{info}</Alert>}
      <div className="a-toolbar">
        <input placeholder="Search name, email, workspace…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })}><option value="">All plans</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      <div className="a-card a-scroll">
        <table className="a-tbl"><thead><tr><th>Business</th><th>Owner</th><th>Plan</th><th>Status</th><th>Ends</th><th>Joined</th><th></th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/admin/businesses/${r.id}`)}>
                <td><b>{r.business_name}</b><br /><span className="muted sm">{r.slug}</span></td>
                <td>{r.owner_name}<br /><span className="muted sm">{r.owner_email}</span></td>
                <td>{r.plan_name || '—'}<br /><span className="muted sm">{r.billing_cycle}</span></td>
                <td><Pill s={r.status} /></td><td>{r.current_period_end ? fmtDate(r.current_period_end) : '—'}</td><td>{fmtDate(r.created_at)}</td>
                <td>{r.provisioned ? <button className="a-btn sm" onClick={(e) => { e.stopPropagation(); openClientPos(api, r.id, setErr) }}>Open POS</button> : null}</td>
              </tr>
            ))}
            {rows && !rows.length && <tr><td colSpan={7} className="muted">No businesses match.</td></tr>}
          </tbody></table>
      </div>
      {adding && <NewBusiness plans={plans} onClose={() => setAdding(false)} onDone={(id) => nav(`/admin/businesses/${id}`)} />}
    </>
  )
}

export function BusinessDetail() {
  const { id } = useParams()
  const { api, isOwner } = useAdmin()
  const { cfg } = useSite()
  const nav = useNavigate()
  const [d, setD] = useState(null)
  const [plans, setPlans] = useState([])
  const [f, setF] = useState(null)
  const [msg, setMsg] = useState(null)
  const [ext, setExt] = useState({ months: 1, days: 0 })
  const [pw, setPw] = useState('')
  const [del, setDel] = useState(null)
  const sym = cfg?.general.currencySymbol || ''

  const load = () => api.get(`admin/tenants/${id}`).then((r) => {
    setD(r)
    setF({ businessName: r.business_name, ownerName: r.owner_name, ownerEmail: r.owner_email, ownerPhone: r.owner_phone || '', status: r.status, planId: r.plan_id || '', billingCycle: r.billing_cycle, currentPeriodEnd: r.current_period_end ? r.current_period_end.slice(0, 10) : '', notes: r.notes || '' })
  }).catch((e) => setMsg({ kind: 'bad', text: e.message }))
  useEffect(() => { load(); api.get('admin/plans').then(setPlans).catch(() => {}) }, [id])
  const act = async (fn, ok) => { setMsg(null); try { await fn(); if (ok) setMsg({ kind: 'ok', text: ok }); await load() } catch (e) { setMsg({ kind: 'bad', text: e.message }) } }
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })

  if (!d || !f) return <p className="muted">{msg ? <Alert kind="bad">{msg.text}</Alert> : 'Loading…'}</p>
  const sub = d.subscription

  async function openPos() {
    await openClientPos(api, id, (text) => setMsg({ kind: 'bad', text }))
  }
  return (
    <>
      <Head title={d.business_name} sub={`${d.slug} · joined ${fmtDate(d.created_at)}`}>
        <Link className="a-btn" to="/admin/businesses">← All</Link>
        {d.provisioned && <button className="a-btn" onClick={openPos}>Open POS as owner</button>}
      </Head>
      <Alert kind={msg?.kind}>{msg?.text}</Alert>
      {sub.message && <Alert kind={sub.blocked ? 'bad' : 'warn'}>State: <b>{sub.state}</b> - {sub.message}</Alert>}

      <div className="a-grid3" style={{ marginBottom: 16 }}>
        <div className="a-kpi"><small>Status</small><b style={{ fontSize: 20 }}><Pill s={d.status} /> <span className="sm muted">{sub.state}</span></b></div>
        <div className="a-kpi"><small>Plan</small><b style={{ fontSize: 20 }}>{d.plan_name || '—'}</b><small>{d.billing_cycle} · ends {d.current_period_end ? fmtDate(d.current_period_end) : 'never'}</small></div>
        <div className="a-kpi"><small>Usage</small>{d.usage ? <><b style={{ fontSize: 20 }}>{d.usage.orders} orders</b><small>{d.usage.users} users · {d.usage.branches} branches · {d.usage.products} products · {money(sym, d.usage.revenue)} sold</small></> : <b style={{ fontSize: 20 }}>—</b>}</div>
      </div>

      <div className="a-grid2">
        <form className="a-card" onSubmit={(e) => { e.preventDefault(); act(() => api.put(`admin/tenants/${id}`, f), 'Saved') }}>
          <h2>Details & subscription</h2>
          <div className="a-row2"><Field label="Business name"><input required value={f.businessName} onChange={up('businessName')} /></Field><Field label="Owner"><input required value={f.ownerName} onChange={up('ownerName')} /></Field></div>
          <div className="a-row2"><Field label="Email"><input required type="email" value={f.ownerEmail} onChange={up('ownerEmail')} /></Field><Field label="Phone"><input value={f.ownerPhone} onChange={up('ownerPhone')} /></Field></div>
          <div className="a-row3">
            <Field label="Status"><select value={f.status} onChange={up('status')}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="Plan"><select value={f.planId} onChange={up('planId')}><option value="">—</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Billing"><select value={f.billingCycle} onChange={up('billingCycle')}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></Field>
          </div>
          <Field label="Subscription ends" hint="Empty = never expires"><input type="date" value={f.currentPeriodEnd} onChange={up('currentPeriodEnd')} /></Field>
          <Field label="Internal notes"><textarea rows={3} value={f.notes} onChange={up('notes')} /></Field>
          <button className="a-btn pri">Save changes</button>
          {d.status !== 'suspended' ? <button type="button" className="a-btn bad right" onClick={() => act(() => api.put(`admin/tenants/${id}`, { ...f, status: 'suspended' }), 'Suspended')}>Suspend</button>
            : <button type="button" className="a-btn right" onClick={() => act(() => api.put(`admin/tenants/${id}`, { ...f, status: 'active' }), 'Re-activated')}>Re-activate</button>}
        </form>

        <div>
          <div className="a-card">
            <h2>Extend access</h2>
            <div className="a-row2"><Field label="Months"><input type="number" min="0" value={ext.months} onChange={(e) => setExt({ ...ext, months: e.target.value })} /></Field><Field label="Days"><input type="number" min="0" value={ext.days} onChange={(e) => setExt({ ...ext, days: e.target.value })} /></Field></div>
            <button className="a-btn" onClick={() => act(() => api.post(`admin/tenants/${id}/extend`, ext), 'Access extended')}>Extend</button>
          </div>
          {d.provisioned && <div className="a-card">
            <h2>Reset owner password</h2>
            <Field label="New password"><input minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <button className="a-btn" disabled={pw.length < 8} onClick={() => act(async () => { await api.post(`admin/tenants/${id}/reset-password`, { password: pw }); setPw('') }, 'Password reset')}>Reset password</button>
          </div>}
          {isOwner && <div className="a-card"><h2>Danger zone</h2><p className="muted sm">Permanently deletes the business and ALL its data (products, orders, users...).</p><button className="a-btn bad" onClick={() => setDel('')}>Delete business…</button></div>}
        </div>
      </div>

      <div className="a-card a-scroll">
        <h2>Terms accepted</h2>
        <table className="a-tbl"><thead><tr><th>Name</th><th>Email</th><th>Accepted at</th><th>IP</th><th>Terms fingerprint</th></tr></thead>
          <tbody>{(d.acceptances || []).map((a, k) => <tr key={k} title={a.notice || ''}><td>{a.name}</td><td>{a.email}</td><td>{fmtDT(a.accepted_at)}</td><td>{a.ip || '—'}</td><td className="muted sm">{(a.terms_hash || '').slice(0, 12)}</td></tr>)}
            {!(d.acceptances || []).length && <tr><td colSpan={5} className="muted">No record (created by an admin, or before this was tracked).</td></tr>}</tbody></table>
      </div>

      <div className="a-card a-scroll">
        <div className="gap" style={{ justifyContent: 'space-between' }}><h2>Invoices</h2>
          <button className="a-btn sm" onClick={() => act(async () => { const p = plans.find((x) => x.id === f.planId) || plans[0]; await api.post(`admin/tenants/${id}/invoice`, { planId: p.id, cycle: f.billingCycle }) }, 'Invoice created')}>+ New invoice</button></div>
        <table className="a-tbl"><thead><tr><th>Number</th><th>Plan</th><th>Total</th><th>Status</th><th>Created</th><th>Paid</th></tr></thead>
          <tbody>{d.invoices.map((i) => <tr key={i.id}><td><Link to={`/admin/invoices?open=${i.id}`}>{i.number}</Link></td><td>{i.plan_name} · {i.cycle}</td><td>{money(i.currency, i.total)}</td><td><Pill s={i.status} /></td><td>{fmtDT(i.created_at)}</td><td>{i.paid_at ? fmtDate(i.paid_at) : '—'}</td></tr>)}
            {!d.invoices.length && <tr><td colSpan={6} className="muted">No invoices.</td></tr>}</tbody></table>
      </div>

      {del !== null && (
        <Modal title="Delete business" onClose={() => setDel(null)}>
          <Alert kind="bad">This cannot be undone. Type <b>{d.slug}</b> to confirm.</Alert>
          <Field label="Workspace code"><input value={del} onChange={(e) => setDel(e.target.value)} /></Field>
          <button className="a-btn bad" disabled={del !== d.slug} onClick={() => act(async () => { await api.del(`admin/tenants/${id}?confirm=${encodeURIComponent(del)}`); nav('/admin/businesses') })}>Delete forever</button>
        </Modal>
      )}
    </>
  )
}
