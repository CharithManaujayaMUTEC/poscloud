import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { Banner, PageHead } from '../components/ui.jsx'

const fmt = (d) => (d ? new Date(d).toLocaleDateString() : '—')
const limitText = (n) => (n === null || n === undefined ? 'Unlimited' : n)

export default function Billing() {
  const { can, subscription, refreshSubscription } = useAuth()
  const [d, setD] = useState(null)
  const [cycle, setCycle] = useState('monthly')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)

  const load = () => api.get('billing/overview').then((r) => { setD(r); setCycle(r.cycle || 'monthly') }).catch((e) => setMsg({ kind: 'bad', text: e.message }))
  useEffect(() => { load() }, [])

  async function choose(plan) {
    setBusy(plan.id); setMsg(null)
    try {
      const r = await api.post('billing/checkout', { planId: plan.id, cycle })
      if (r.free) { await refreshSubscription(); await load(); setMsg({ kind: 'ok', text: 'Switched to the free plan.' }) }
      else window.location.href = `/checkout/${r.token}`
    } catch (e) { setMsg({ kind: 'bad', text: e.message }) } finally { setBusy('') }
  }

  if (!can('billing.manage')) return <div className="card pad empty">Only the business owner can manage the subscription. Please contact them.</div>
  if (!d) return <div className="card pad empty">{msg ? <Banner kind="bad">{msg.text}</Banner> : 'Loading…'}</div>

  const sub = d.subscription || subscription
  const cur = d.plan
  const tone = sub.blocked ? 'bad' : sub.state === 'grace' ? 'warn' : sub.state === 'trial' ? 'info' : 'ok'
  const price = (p) => (cycle === 'yearly' ? p.price_yearly : p.price_monthly)

  return (
    <>
      <PageHead title="Subscription" sub="Your plan, usage and invoices" />
      {sub.message && <Banner kind={tone === 'bad' ? 'bad' : 'warn'}>{sub.message}</Banner>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      <div className="card pad" style={{ marginBottom: 16 }}>
        <div className="row between wrap">
          <div>
            <small className="muted">Current plan</small>
            <h2 style={{ marginTop: 2 }}>{cur?.name || '—'} <span className={`pill ${tone}`} style={{ verticalAlign: 'middle' }}>{sub.state}</span></h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {sub.periodEnd ? <>{sub.state === 'trial' ? 'Trial ends' : sub.blocked ? 'Expired on' : 'Renews / ends'} <b>{fmt(sub.periodEnd)}</b>{sub.daysLeft > 0 && ` (${sub.daysLeft} day${sub.daysLeft === 1 ? '' : 's'} left)`}</> : 'No expiry'}
            </p>
          </div>
          <div className="row gap wrap">
            {[['Branches', d.usage.branches, cur?.max_branches], ['Users', d.usage.users, cur?.max_users], ['Products', d.usage.products, cur?.max_products]].map(([l, n, max]) => (
              <div key={l} className="chip" style={{ display: 'block', textAlign: 'center', borderRadius: 16 }}>
                <small className="muted">{l}</small><div><b>{n}</b> / {limitText(max)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="row between wrap" style={{ marginBottom: 10 }}>
        <h3>Renew or change plan</h3>
        <div className="seg">
          {['monthly', 'yearly'].map((c) => <button key={c} className={cycle === c ? 'active' : ''} onClick={() => setCycle(c)}>{c === 'monthly' ? 'Monthly' : 'Yearly'}</button>)}
        </div>
      </div>
      <div className="plan-grid">
        {d.plans.map((p) => {
          const isCur = cur?.id === p.id
          return (
            <div key={p.id} className={`card pad plan ${p.popular ? 'hot' : ''}`}>
              <div className="row between"><b>{p.name}</b>{isCur && <span className="pill ok">Current</span>}</div>
              <div className="plan-price">{price(p) === 0 ? 'Free' : <>{d.currencySymbol} {Number(price(p)).toLocaleString()}<small>/{cycle === 'yearly' ? 'year' : 'month'}</small></>}</div>
              <ul className="plan-list">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
              <button className={`btn block ${p.popular ? 'primary' : ''}`} disabled={!!busy} onClick={() => choose(p)}>
                {busy === p.id ? 'Please wait…' : isCur ? (sub.blocked || sub.state === 'grace' ? 'Renew now' : 'Renew / extend') : 'Switch to this plan'}
              </button>
            </div>
          )
        })}
      </div>
      {d.taxPercent > 0 && <p className="muted sm">{d.taxLabel} of {d.taxPercent}% is added at checkout.</p>}

      <div className="card pad" style={{ marginTop: 16 }}>
        <h3 style={{ marginBottom: 10 }}>Invoices</h3>
        <table className="table">
          <thead><tr><th>Invoice</th><th>Date</th><th>Plan</th><th>Total</th><th>Status</th><th /></tr></thead>
          <tbody>
            {d.invoices.map((i) => (
              <tr key={i.id}>
                <td>{i.number}</td><td>{fmt(i.created_at)}</td><td>{i.plan_name} · {i.cycle}</td>
                <td>{i.currency} {Number(i.total).toLocaleString()}</td>
                <td><span className={`pill ${i.status === 'paid' ? 'ok' : i.status === 'awaiting_review' ? 'warn' : ''}`}>{i.status.replace('_', ' ')}</span></td>
                <td className="end">{i.status !== 'paid' && <a className="btn sm" href={`/checkout/${i.token}`}>Pay</a>}</td>
              </tr>
            ))}
            {!d.invoices.length && <tr><td colSpan={6} className="empty">No invoices yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
