import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAdmin } from './AdminApp.jsx'
import { useSite } from '../site/SiteContext.jsx'
import { Head, Pill, Alert, fmtDate } from './ui.jsx'
import { money } from '../shared/http.js'

export default function Dashboard() {
  const { api } = useAdmin()
  const { cfg } = useSite()
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api.get('admin/dashboard').then(setD).catch((e) => setErr(e.message)) }, [])
  if (err) return <Alert kind="bad">{err}</Alert>
  if (!d) return <p className="muted">Loading…</p>
  const sym = cfg?.general.currencySymbol || ''
  const max = Math.max(1, ...d.series.map((s) => Number(s.revenue)))
  const t = d.tenants
  return (
    <>
      <Head title="Dashboard" sub="How your SaaS is doing" />
      {d.awaiting.length > 0 && (
        <div className="a-alert warn">{d.awaiting.length} bank transfer(s) waiting for review. <Link to="/admin/invoices?status=awaiting_review">Review now →</Link></div>
      )}
      <div className="a-kpis">
        <div className="a-kpi pri"><small>Monthly recurring revenue</small><b>{money(sym, d.mrr)}</b></div>
        <div className="a-kpi"><small>Revenue this month</small><b>{money(sym, d.revenueMonth)}</b></div>
        <div className="a-kpi"><small>Revenue all time</small><b>{money(sym, d.revenueTotal)}</b></div>
        <div className="a-kpi"><small>Businesses</small><b>{d.totalTenants}</b><small>{t.active || 0} active · {t.trial || 0} trial · {t.pending || 0} pending · {t.suspended || 0} suspended</small></div>
      </div>
      <div className="a-grid2">
        <div className="a-card">
          <h2>Revenue (last 12 months)</h2>
          {d.series.length ? <div className="a-bars">{d.series.map((s) => <div key={s.month} title={`${s.n} payment(s)`}><span>{Number(s.revenue) >= 1000 ? `${Math.round(s.revenue / 1000)}k` : Math.round(s.revenue)}</span><i style={{ height: `${(Number(s.revenue) / max) * 100}%` }} /><span>{s.month.slice(2)}</span></div>)}</div> : <p className="muted">No payments yet.</p>}
        </div>
        <div className="a-card">
          <h2>Expiring within 7 days</h2>
          {d.expiring.length ? d.expiring.map((x) => <div key={x.id} className="gap" style={{ justifyContent: 'space-between', padding: '6px 0' }}><Link to={`/admin/businesses/${x.id}`}>{x.business_name}</Link><span className="muted sm">{fmtDate(x.current_period_end)} <Pill s={x.status} /></span></div>) : <p className="muted">Nothing is about to expire.</p>}
        </div>
      </div>
      <div className="a-card">
        <div className="gap" style={{ justifyContent: 'space-between' }}><h2>Newest businesses</h2><Link to="/admin/businesses">View all</Link></div>
        <div className="a-scroll"><table className="a-tbl"><thead><tr><th>Business</th><th>Owner</th><th>Plan</th><th>Status</th><th>Joined</th></tr></thead>
          <tbody>{d.recent.map((r) => <tr key={r.id}><td><Link to={`/admin/businesses/${r.id}`}>{r.business_name}</Link></td><td>{r.owner_name}</td><td>{r.plan_name || '—'}</td><td><Pill s={r.status} /></td><td>{fmtDate(r.created_at)}</td></tr>)}
            {!d.recent.length && <tr><td colSpan={5} className="muted">No businesses yet - share your website to get the first sign-up.</td></tr>}</tbody></table></div>
      </div>
    </>
  )
}
