import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdmin } from './AdminApp.jsx'
import { Head, Pill, Alert, Field, Check, Modal, fmtDate, fmtDT } from './ui.jsx'
import { money } from '../shared/http.js'

const FEATURES = [
  ['finance', 'Finance & expenses'], ['sales_analytics', 'Sales analytics'], ['shifts', 'Shifts & cash drawer'],
  ['activity_log', 'Activity log'], ['custom_roles', 'Custom roles & access'],
]
const blank = { name: '', tagline: '', price_monthly: 0, price_yearly: 0, trial_days: 0, max_branches: 1, max_users: 3, max_products: null, popular: false, active: true, sort_order: 10, features: { finance: true, sales_analytics: true, shifts: true, activity_log: true, custom_roles: true }, highlights: [] }

function PlanForm({ plan, onClose, onSaved }) {
  const { api } = useAdmin()
  const [f, setF] = useState({ ...plan, highlightsText: (plan.highlights || []).join('\n') })
  const [err, setErr] = useState('')
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const lim = (k) => (e) => setF({ ...f, [k]: e.target.value === '' ? null : Number(e.target.value) })
  async function save(e) {
    e.preventDefault()
    const body = { ...f, highlights: f.highlightsText.split('\n') }
    try { f.id ? await api.put(`admin/plans/${f.id}`, body) : await api.post('admin/plans', body); onSaved() } catch (x) { setErr(x.message) }
  }
  return (
    <Modal title={f.id ? `Edit ${plan.name}` : 'New plan'} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="a-row2"><Field label="Name"><input required value={f.name} onChange={up('name')} /></Field><Field label="Tagline"><input value={f.tagline || ''} onChange={up('tagline')} /></Field></div>
        <div className="a-row3">
          <Field label="Monthly price" hint="0 and 0 = free plan"><input type="number" min="0" step="0.01" value={f.price_monthly} onChange={up('price_monthly')} /></Field>
          <Field label="Yearly price"><input type="number" min="0" step="0.01" value={f.price_yearly} onChange={up('price_yearly')} /></Field>
          <Field label="Free trial (days)" hint="0 = no trial"><input type="number" min="0" value={f.trial_days} onChange={up('trial_days')} /></Field>
        </div>
        <div className="a-row3">
          <Field label="Max branches" hint="Empty = unlimited"><input type="number" min="1" value={f.max_branches ?? ''} onChange={lim('max_branches')} /></Field>
          <Field label="Max users"><input type="number" min="1" value={f.max_users ?? ''} onChange={lim('max_users')} /></Field>
          <Field label="Max products"><input type="number" min="1" value={f.max_products ?? ''} onChange={lim('max_products')} /></Field>
        </div>
        <Field label="Included features"><div className="a-row2">{FEATURES.map(([k, l]) => <Check key={k} checked={f.features[k] !== false} onChange={(v) => setF({ ...f, features: { ...f.features, [k]: v } })}>{l}</Check>)}</div></Field>
        <Field label="Bullet points shown on the pricing card" hint="One per line"><textarea rows={5} value={f.highlightsText} onChange={up('highlightsText')} /></Field>
        <div className="a-row3"><Field label="Sort order"><input type="number" value={f.sort_order} onChange={up('sort_order')} /></Field><div><Check checked={f.popular} onChange={(v) => setF({ ...f, popular: v })}>Highlight as “Most Popular”</Check><Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}>Visible & purchasable</Check></div></div>
        <Alert kind="bad">{err}</Alert>
        <button className="a-btn pri">Save plan</button>
      </form>
    </Modal>
  )
}

export function Plans() {
  const { api } = useAdmin()
  const [rows, setRows] = useState(null)
  const [edit, setEdit] = useState(null)
  const [msg, setMsg] = useState(null)
  const load = () => api.get('admin/plans').then(setRows).catch((e) => setMsg({ kind: 'bad', text: e.message }))
  useEffect(() => { load() }, [])
  const remove = async (p) => {
    if (!confirm(`Delete plan ${p.name}?`)) return
    try { await api.del(`admin/plans/${p.id}`); load() } catch (e) { setMsg({ kind: 'bad', text: e.message }) }
  }
  return (
    <>
      <Head title="Plans & pricing" sub="Shown on your website and at checkout. Changes apply immediately."><button className="a-btn pri" onClick={() => setEdit(blank)}>+ New plan</button></Head>
      <Alert kind={msg?.kind}>{msg?.text}</Alert>
      <div className="a-card a-scroll">
        <table className="a-tbl"><thead><tr><th>Plan</th><th>Monthly</th><th>Yearly</th><th>Trial</th><th>Limits (branches / users / products)</th><th>Businesses</th><th /></tr></thead>
          <tbody>{rows?.map((p) => (
            <tr key={p.id}>
              <td><b>{p.name}</b> {p.popular && <Pill s="trial">popular</Pill>} {!p.active && <Pill s="cancelled">hidden</Pill>}<br /><span className="muted sm">{p.tagline}</span></td>
              <td>{p.price_monthly === 0 && p.price_yearly === 0 ? 'Free' : p.price_monthly.toLocaleString()}</td><td>{p.price_yearly.toLocaleString()}</td><td>{p.trial_days ? `${p.trial_days} d` : '—'}</td>
              <td>{[p.max_branches, p.max_users, p.max_products].map((x) => x ?? '∞').join(' / ')}</td><td>{p.tenant_count}</td>
              <td className="r"><button className="a-btn sm" onClick={() => setEdit(p)}>Edit</button> <button className="a-btn sm bad" onClick={() => remove(p)}>Delete</button></td>
            </tr>))}</tbody></table>
      </div>
      {edit && <PlanForm plan={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
    </>
  )
}

function InvoiceView({ id, onClose, onChanged }) {
  const { api } = useAdmin()
  const [i, setI] = useState(null)
  const [msg, setMsg] = useState(null)
  const [reason, setReason] = useState('')
  useEffect(() => { api.get(`admin/invoices/${id}`).then(setI).catch((e) => setMsg({ kind: 'bad', text: e.message })) }, [id])
  const act = async (fn, text) => { try { await fn(); onChanged(); const r = await api.get(`admin/invoices/${id}`); setI(r); setMsg({ kind: 'ok', text }) } catch (e) { setMsg({ kind: 'bad', text: e.message }) } }
  if (!i) return <Modal title="Invoice" onClose={onClose}>{msg ? <Alert kind="bad">{msg.text}</Alert> : 'Loading…'}</Modal>
  const open = i.status !== 'paid'
  return (
    <Modal title={`Invoice ${i.number}`} onClose={onClose} wide>
      <Alert kind={msg?.kind}>{msg?.text}</Alert>
      <div className="a-row2">
        <div><p><b>{i.business_name}</b> ({i.slug})<br />{i.owner_name} · {i.owner_email}</p><p>{i.description}<br /><b>{money(i.currency, i.total)}</b> {Number(i.tax) > 0 && <span className="muted sm">(incl. {money(i.currency, i.tax)} tax)</span>}</p>
          <p>Status: <Pill s={i.status} /> · Method: {i.method || '—'} {i.payment_ref && <span className="muted sm">({i.payment_ref})</span>}<br /><span className="muted sm">Created {fmtDT(i.created_at)}{i.paid_at && ` · Paid ${fmtDT(i.paid_at)}`}{i.period_end && ` · Period ends ${fmtDate(i.period_end)}`}</span></p>
          {i.bank_note && <p><b>Customer note:</b> {i.bank_note}</p>}
          {i.reject_reason && <p className="muted">Last rejection: {i.reject_reason}</p>}</div>
        <div>{i.bank_slip ? (i.bank_slip.startsWith('data:application/pdf') ? <a href={i.bank_slip} download="slip.pdf" className="a-btn">Download PDF slip</a> : <a href={i.bank_slip} target="_blank" rel="noreferrer"><img src={i.bank_slip} alt="Bank slip" style={{ maxWidth: '100%', maxHeight: 300, borderRadius: 12, border: '1px solid var(--line)' }} /></a>) : <p className="muted">No slip uploaded.</p>}</div>
      </div>
      {open && (
        <div className="gap mt">
          <button className="a-btn pri" onClick={() => act(() => api.post(`admin/invoices/${id}/approve`), 'Payment approved - subscription activated')}>Approve payment</button>
          <button className="a-btn" onClick={() => act(() => api.post(`admin/invoices/${id}/mark-paid`, {}), 'Marked as paid')}>Mark as paid (manual)</button>
          <input style={{ maxWidth: 220 }} placeholder="Rejection reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="a-btn bad" disabled={!reason} onClick={() => act(() => api.post(`admin/invoices/${id}/reject`, { reason }), 'Rejected - the customer was notified')}>Reject</button>
        </div>
      )}
    </Modal>
  )
}

export function Invoices() {
  const { api } = useAdmin()
  const [sp, setSp] = useSearchParams()
  const [rows, setRows] = useState(null)
  const [status, setStatus] = useState(sp.get('status') || '')
  const [q, setQ] = useState('')
  const open = sp.get('open')
  const load = () => api.get(`admin/invoices?status=${status}&q=${encodeURIComponent(q)}`).then(setRows).catch(() => {})
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t) }, [status, q])
  return (
    <>
      <Head title="Payments & invoices" sub="Card payments confirm automatically; bank transfers wait for your approval." />
      <div className="a-toolbar">
        <input placeholder="Search business or invoice no." value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{['awaiting_review', 'pending', 'paid', 'failed'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select>
      </div>
      <div className="a-card a-scroll">
        <table className="a-tbl"><thead><tr><th>Invoice</th><th>Business</th><th>Plan</th><th>Total</th><th>Method</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>{rows?.map((r) => (
            <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => setSp({ ...(status ? { status } : {}), open: r.id })}>
              <td><b>{r.number}</b>{r.has_slip ? ' 📎' : ''}</td><td><Link to={`/admin/businesses/${r.tenant_id}`} onClick={(e) => e.stopPropagation()}>{r.business_name}</Link></td>
              <td>{r.plan_name} · {r.cycle}</td><td>{money(r.currency, r.total)}</td><td>{r.method || '—'}</td><td><Pill s={r.status} /></td><td>{fmtDate(r.paid_at || r.created_at)}</td>
            </tr>))}
            {rows && !rows.length && <tr><td colSpan={7} className="muted">No invoices.</td></tr>}</tbody></table>
      </div>
      {open && <InvoiceView id={open} onClose={() => setSp(status ? { status } : {})} onChanged={load} />}
    </>
  )
}

export function Messages() {
  const { api } = useAdmin()
  const [rows, setRows] = useState(null)
  const load = () => api.get('admin/messages').then(setRows).catch(() => {})
  useEffect(() => { load() }, [])
  const toggle = async (m) => { await api.put(`admin/messages/${m.id}`, { status: m.status === 'new' ? 'done' : 'new' }); load() }
  return (
    <>
      <Head title="Messages" sub="From the contact form on your website" />
      {rows?.map((m) => (
        <div key={m.id} className="a-card"><div className="gap" style={{ justifyContent: 'space-between' }}><div><b>{m.name}</b> · <a href={`mailto:${m.email}`}>{m.email}</a> {m.phone && <span className="muted">· {m.phone}</span>}<br /><span className="muted sm">{fmtDT(m.created_at)}</span></div>
          <div className="gap"><Pill s={m.status === 'new' ? 'pending' : 'active'}>{m.status}</Pill><button className="a-btn sm" onClick={() => toggle(m)}>{m.status === 'new' ? 'Mark done' : 'Reopen'}</button></div></div>
          <p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{m.message}</p></div>
      ))}
      {rows && !rows.length && <div className="a-card muted">No messages yet.</div>}
    </>
  )
}

export function Staff() {
  const { api, admin } = useAdmin()
  const [rows, setRows] = useState(null)
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState('')
  const [pw, setPw] = useState({ current: '', password: '' })
  const [pwMsg, setPwMsg] = useState(null)
  const load = () => api.get('admin/staff').then(setRows).catch(() => {})
  useEffect(() => { load() }, [])
  async function save(e) {
    e.preventDefault(); setErr('')
    try { edit.id ? await api.put(`admin/staff/${edit.id}`, edit) : await api.post('admin/staff', edit); setEdit(null); load() } catch (x) { setErr(x.message) }
  }
  return (
    <>
      <Head title="Admin users" sub="People who can sign in to this dashboard. Staff can manage businesses and payments; owners can also change settings and plans."><button className="a-btn pri" onClick={() => setEdit({ name: '', email: '', password: '', role: 'staff', active: true })}>+ Add user</button></Head>
      <div className="a-card a-scroll"><table className="a-tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last sign-in</th><th /></tr></thead>
        <tbody>{rows?.map((a) => <tr key={a.id}><td>{a.name} {!a.active && <Pill s="cancelled">disabled</Pill>}</td><td>{a.email}</td><td>{a.role}</td><td>{fmtDT(a.last_login)}</td><td className="r"><button className="a-btn sm" onClick={() => { setErr(''); setEdit({ ...a, password: '' }) }}>Edit</button></td></tr>)}</tbody></table></div>
      <div className="a-card" style={{ maxWidth: 460 }}>
        <h2>Change my password</h2>
        <Field label="Current password"><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
        <Field label="New password"><input type="password" minLength={8} value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></Field>
        <Alert kind={pwMsg?.kind}>{pwMsg?.text}</Alert>
        <button className="a-btn" onClick={async () => { try { await api.post('admin/auth/password', pw); setPw({ current: '', password: '' }); setPwMsg({ kind: 'ok', text: 'Password changed' }) } catch (x) { setPwMsg({ kind: 'bad', text: x.message }) } }}>Change password</button>
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edit admin user' : 'New admin user'} onClose={() => setEdit(null)}>
          <form onSubmit={save}>
            <Field label="Name"><input required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            {!edit.id && <Field label="Email"><input required type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>}
            <Field label={edit.id ? 'New password (optional)' : 'Password'}><input type="password" minLength={8} required={!edit.id} value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>
            <Field label="Role"><select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })} disabled={edit.id === admin.id}><option value="staff">Staff</option><option value="owner">Owner</option></select></Field>
            {edit.id && edit.id !== admin.id && <Check checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })}>Active</Check>}
            <Alert kind="bad">{err}</Alert><button className="a-btn pri">Save</button>
          </form>
        </Modal>
      )}
    </>
  )
}

export function Logs() {
  const { api } = useAdmin()
  const [rows, setRows] = useState(null)
  useEffect(() => { api.get('admin/logs').then(setRows).catch(() => {}) }, [])
  return (
    <>
      <Head title="Activity" sub="Everything done in this dashboard" />
      <div className="a-card a-scroll"><table className="a-tbl"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
        <tbody>{rows?.map((l) => <tr key={l.id}><td className="sm" style={{ whiteSpace: 'nowrap' }}>{fmtDT(l.created_at)}</td><td>{l.admin_name || '—'}</td><td>{l.summary}</td></tr>)}</tbody></table></div>
    </>
  )
}
