import { useEffect, useMemo, useState } from 'react'
import { useAdmin } from './AdminApp.jsx'
import { useSite } from '../site/SiteContext.jsx'
import { Head, Alert } from './ui.jsx'
import { money } from '../shared/http.js'
import { ENGAGE_ORDER } from '../site/track.js'

const num = (v) => Number(v || 0).toLocaleString()
const pct = (v) => `${(Number(v) || 0).toFixed(1)}%`
const BRAND = '#6d3ff2'

// One-series line/area chart with a crosshair tooltip. Axis: 0 to a rounded max.
function Line({ rows, k, label }) {
  const [hov, setHov] = useState(null)
  const W = 640, H = 200, L = 36, B = 24, T = 10, R = 8
  const max = Math.max(1, ...rows.map((r) => r[k]))
  const top = max <= 5 ? max : Math.ceil(max / 5) * 5
  const x = (i) => L + (rows.length <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (rows.length - 1))
  const y = (v) => T + (H - T - B) * (1 - v / top)
  const pts = rows.map((r, i) => `${x(i)},${y(r[k])}`).join(' ')
  const ticks = [0, 0.5, 1].map((f) => Math.round(top * f))
  const step = Math.max(1, Math.ceil(rows.length / 6))
  if (!rows.length) return <p className="muted">No data in this period yet.</p>
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${label} per day`} onMouseLeave={() => setHov(null)}
        onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W; setHov(Math.max(0, Math.min(rows.length - 1, Math.round(((px - L) / (W - L - R)) * (rows.length - 1))))) }}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e9e6f7" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6b6890">{num(t)}</text></g>)}
        {rows.length > 1 && <polygon points={`${L},${y(0)} ${pts} ${x(rows.length - 1)},${y(0)}`} fill={BRAND} opacity=".10" />}
        <polyline points={pts} fill="none" stroke={BRAND} strokeWidth="2" strokeLinejoin="round" />
        {rows.map((r, i) => i % step === 0 && <text key={r.d} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#6b6890">{r.d.slice(5)}</text>)}
        {hov != null && <g><line x1={x(hov)} x2={x(hov)} y1={T} y2={y(0)} stroke="#b9b3e6" /><circle cx={x(hov)} cy={y(rows[hov][k])} r="5" fill={BRAND} stroke="#fff" strokeWidth="2" /></g>}
      </svg>
      {hov != null && <div className="tr-tip" style={{ left: `${(x(hov) / W) * 100}%` }}><b>{rows[hov].d}</b><br />{label}: {num(rows[hov][k])}</div>}
    </div>
  )
}

// Horizontal bars, one hue, every row labelled with its value.
function Bars({ rows, name = (r) => r.name, value = (r) => r.visitors, extra, empty = 'Nothing yet.' }) {
  const max = Math.max(1, ...rows.map(value))
  if (!rows.length) return <p className="muted">{empty}</p>
  return <div className="tr-bars">{rows.map((r, i) => (
    <div key={i} className="tr-row" title={`${name(r)}: ${num(value(r))}`}>
      <span className="tr-name">{name(r)}</span>
      <span className="tr-track"><i style={{ width: `${Math.max(2, (value(r) / max) * 100)}%` }} /></span>
      <b>{num(value(r))}</b>{extra && <small className="muted">{extra(r)}</small>}
    </div>))}</div>
}

export default function Traffic() {
  const { api } = useAdmin()
  const { cfg } = useSite()
  const [days, setDays] = useState(30)
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { setD(null); api.get(`admin/analytics?days=${days}`).then(setD).catch((e) => setErr(e.message)) }, [days])
  const sym = cfg?.general.currencySymbol || ''
  const f = d?.funnel
  const steps = useMemo(() => f && [
    ['Visited the site', f.visitors], ['Opened the sign-up page', f.signupPage], ['Signed up', f.signedUp], ['Reached payment', f.checkout], ['Paid', f.paid],
  ], [f])
  if (err) return <Alert kind="bad">{err}</Alert>
  const k = d?.kpis
  return (
    <>
      <Head title="Traffic & marketing" sub="Who visits the website, where they come from and what they do. Counted by this site itself, no cookies.">
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </Head>
      {!d ? <p className="muted">Loading…</p> : <>
        <div className="a-kpis">
          <div className="a-kpi pri"><small>Visitors</small><b>{num(k.visitors)}</b><small>{num(k.sessions)} visits · {num(k.pageviews)} page views</small></div>
          <div className="a-kpi"><small>Clicks on buttons & links</small><b>{num(k.clicks)}</b></div>
          <div className="a-kpi"><small>Sign-ups</small><b>{num(k.signups)}</b><small>{pct(k.conversion)} of visitors</small></div>
          <div className="a-kpi"><small>Paid</small><b>{num(k.purchases)}</b><small>{money(sym, k.revenue)} · bounce {pct(k.bounceRate)}</small></div>
        </div>
        {!k.visitors && <Alert kind="info">No visits recorded yet. Visits appear here a few seconds after someone opens the website. Your own admin pages are not counted.</Alert>}
        <div className="a-grid2">
          <div className="a-card"><h2>Visitors per day</h2><Line rows={d.daily} k="visitors" label="Visitors" /></div>
          <div className="a-card"><h2>Sign-ups per day</h2><Line rows={d.daily} k="signups" label="Sign-ups" /></div>
        </div>
        <div className="a-grid2">
          <div className="a-card"><h2>From visit to payment</h2>
            <Bars rows={steps} name={(r) => r[0]} value={(r) => r[1]} extra={(r) => (f.visitors ? ` ${pct((r[1] / f.visitors) * 100)}` : '')} />
            <p className="muted sm">Each step counts people (not page views). A big drop shows where visitors give up.</p></div>
          <div className="a-card"><h2>Where visitors come from</h2>
            <Bars rows={d.channels} extra={(r) => ` ${r.signups} sign-up${r.signups === 1 ? '' : 's'}`} />
            <p className="muted sm">"Meta ads" = visitors who arrived through your Facebook/Instagram ads (utm or fbclid). Add <code>?utm_source=facebook&utm_campaign=name</code> to ad links for names below.</p></div>
        </div>
        <div className="a-grid2">
          <div className="a-card"><h2>Ad campaigns</h2>
            <Bars rows={d.campaigns} empty="No campaign names yet. Add ?utm_campaign=your-name to the ad's website URL." extra={(r) => ` ${r.signups} sign-up${r.signups === 1 ? '' : 's'} · ${r.purchases} paid`} /></div>
          <div className="a-card"><h2>Most clicked buttons & links</h2><Bars rows={d.clicks} name={(r) => r.label} value={(r) => r.n} empty="No clicks yet." /></div>
        </div>
        <div className="a-card" style={{ marginBottom: 14 }}><h2>How far visitors read the home page</h2>
          {d.depth.sessions === 0 || d.depth.rows.length === 0 ? <p className="muted">Collecting data. This fills in as visitors open the home page.</p> : <>
            <Bars rows={ENGAGE_ORDER.map((l) => ({ name: l, visitors: d.depth.rows.find((r) => r.label === l)?.n || 0 }))}
              extra={(r) => ` ${pct((r.visitors / d.depth.sessions) * 100)}`} />
            <p className="muted sm">Out of {num(d.depth.sessions)} visits to the home page, how many stayed that long or scrolled to each part. The biggest drop shows where people lose interest. Counting started when this feature went live.</p></>}
        </div>
        <div className="a-grid2">
          <div className="a-card"><h2>Top pages</h2><Bars rows={d.pages} name={(r) => r.path || '/'} value={(r) => r.views} extra={(r) => ` ${num(r.visitors)} visitors`} /></div>
          <div className="a-grid2" style={{ gap: 14 }}>
            <div className="a-card"><h2>Devices</h2><Bars rows={d.devices} /></div>
            <div className="a-card"><h2>Countries</h2><Bars rows={d.countries} /></div>
          </div>
        </div>
        <p className="muted sm">Meta's own numbers (ad spend, reach, cost per sign-up) are in Meta Ads Manager. This page shows what happens on your website after people click.</p>
      </>}
    </>
  )
}
