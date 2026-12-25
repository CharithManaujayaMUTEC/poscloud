import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useSite } from './SiteContext.jsx'
import { Logo } from './Landing.jsx'
import { publicApi, money } from '../shared/http.js'
import { Notice } from './Landing.jsx'
import { track } from './track.js'
import { salePrice } from './promo.js'
import GoogleButton, { OrDivider } from '../shared/GoogleButton.jsx'

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30)

export default function Signup() {
  const { cfg } = useSite()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const [f, setF] = useState({ businessName: '', ownerName: '', email: '', phone: '', workspace: '', password: '', planId: sp.get('plan') || '', cycle: sp.get('cycle') === 'yearly' ? 'yearly' : 'monthly' })
  const [slugTouched, setSlugTouched] = useState(false)
  const [slugInfo, setSlugInfo] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [agree, setAgree] = useState(false)
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => { if (cfg && !f.planId) setF((x) => ({ ...x, planId: (cfg.plans.find((p) => p.popular) || cfg.plans[0])?.id || '' })) }, [cfg])
  useEffect(() => {
    if (f.workspace.length < 3) return setSlugInfo(null)
    const t = setTimeout(() => publicApi.get(`site/slug-check?slug=${encodeURIComponent(f.workspace)}`).then(setSlugInfo).catch(() => {}), 350)
    return () => clearTimeout(t)
  }, [f.workspace])

  async function fromGoogle(credential) {
    try { const g = await publicApi.post('site/google/profile', { credential }); setF((x) => ({ ...x, email: g.email, ownerName: x.ownerName || g.name })) }
    catch (e2) { setErr(e2.message) }
  }
  const plan = useMemo(() => cfg?.plans.find((p) => p.id === f.planId), [cfg, f.planId])
  if (!cfg) return <div className="wrap" style={{ padding: 60 }}>Loading…</div>
  const sym = cfg.general.currencySymbol
  const list = plan ? (f.cycle === 'yearly' ? plan.price_yearly : plan.price_monthly) : 0
  const sale = cfg.billing.promo
  const price = salePrice(list, sale)
  const free = plan && plan.price_monthly === 0 && plan.price_yearly === 0
  const trial = plan && !free && plan.trial_days > 0
  const tax = Math.round(price * (cfg.billing.taxPercent || 0)) / 100

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const r = await publicApi.post('site/signup', { ...f, agree })
      track('CompleteRegistration', { content_name: plan?.name, value: r.activated ? 0 : price, currency: cfg.general.currency || 'LKR', status: true })
      if (r.activated) nav(`/welcome?workspace=${encodeURIComponent(r.workspace)}${r.trial ? `&trial=${r.trial}` : ''}`)
      else nav(`/checkout/${r.token}`)
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  return (
    <div className="formpage">
      <div className="wrap">
        <div className="row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Logo /><a href="/app/" className="sbtn">Already registered? Sign in</a>
        </div>
        {!cfg.general.signupOpen ? (
          <div className="fgrid one"><div className="fcard"><div className="alert warn">New registrations are currently closed. Please <Link to="/contact">contact us</Link>.</div></div></div>
        ) : (
          <form className="fgrid" onSubmit={submit}>
            <div className="fcard">
              <h2 style={{ marginBottom: 6 }}>Create your workspace</h2>
              <p style={{ color: 'var(--muted)', marginTop: 0 }}>It takes about two minutes.</p>
              {cfg.google?.enabled && <><GoogleButton clientId={cfg.google.clientId} onCredential={fromGoogle} text="continue_with" /><small style={{ display: 'block', textAlign: 'center', color: 'var(--muted)' }}>Fills in your name and email. You can also use it to sign in later.</small><OrDivider /></>}
              <div className="two">
                <label className="fld"><span>Business name</span><input required value={f.businessName} onChange={(e) => {
                  const v = e.target.value
                  setF({ ...f, businessName: v, workspace: slugTouched ? f.workspace : slugify(v) })
                }} /></label>
                <label className="fld"><span>Your name</span><input required value={f.ownerName} onChange={up('ownerName')} /></label>
              </div>
              <div className="two">
                <label className="fld"><span>Email</span><input required type="email" value={f.email} onChange={up('email')} /></label>
                <label className="fld"><span>Phone</span><input value={f.phone} onChange={up('phone')} /></label>
              </div>
              <label className="fld"><span>Workspace code</span>
                <input required value={f.workspace} onChange={(e) => { setSlugTouched(true); setF({ ...f, workspace: slugify(e.target.value) }) }} />
                <small style={slugInfo ? { color: slugInfo.available ? '#176b3a' : '#a12626' } : undefined}>
                  {slugInfo ? (slugInfo.available ? '✓ Available' : slugInfo.reason) : 'You and your staff sign in with this code'}
                </small>
              </label>
              <label className="fld"><span>Password</span><input required type="password" minLength={8} value={f.password} onChange={up('password')} /><small>At least 8 characters. Your username will be “owner”.</small></label>
              {err && <div className="alert bad">{err}</div>}
              <Notice text={cfg.general.purchaseNotice} />
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, fontSize: 13 }}>
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
                <span>I agree to the {cfg.general.termsText ? <Link to="/terms" target="_blank">terms</Link> : 'terms'} and {cfg.general.privacyText ? <Link to="/privacy" target="_blank">privacy policy</Link> : 'privacy policy'}.</span>
              </label>
              <button className="sbtn primary block lg" disabled={busy || slugInfo?.available === false}>{busy ? 'Please wait…' : free ? 'Create free workspace' : trial ? `Start ${plan.trial_days}-day free trial` : 'Continue to payment'}</button>
            </div>

            <div className="fcard">
              <h3 style={{ marginBottom: 14 }}>Your plan</h3>
              <div className="plan-pick">
                {cfg.plans.map((p) => (
                  <label key={p.id} className={f.planId === p.id ? 'on' : ''}>
                    <input type="radio" name="plan" checked={f.planId === p.id} onChange={() => setF({ ...f, planId: p.id })} />
                    <span style={{ flex: 1 }}><b>{p.name}</b><br /><small style={{ color: 'var(--muted)' }}>{p.tagline}</small></span>
                    <b>{p.price_monthly === 0 && p.price_yearly === 0 ? 'Free' : money(sym, salePrice(f.cycle === 'yearly' ? p.price_yearly : p.price_monthly, sale))}</b>
                  </label>
                ))}
              </div>
              {!free && <div className="toggle" style={{ margin: '0 0 16px' }}>
                {['monthly', 'yearly'].map((c) => <button type="button" key={c} className={f.cycle === c ? 'on' : ''} onClick={() => setF({ ...f, cycle: c })}>{c === 'monthly' ? 'Monthly' : 'Yearly'}</button>)}
              </div>}
              <div className="sum">
                <div><span>{plan?.name} ({f.cycle})</span><span>{free ? 'Free' : money(sym, list)}</span></div>
                {!free && sale && list > 0 && <div style={{ color: '#0a7d4f', fontWeight: 700 }}><span>🎄 {sale.label} (-{sale.percent}%)</span><span>-{money(sym, list - price)}</span></div>}
                {tax > 0 && <div><span>{cfg.billing.taxLabel} ({cfg.billing.taxPercent}%)</span><span>{money(sym, tax)}</span></div>}
                <div className="t"><span>{trial && cfg ? 'Due after trial' : 'Total'}</span><span>{free ? money(sym, 0) : money(sym, price + tax)}</span></div>
              </div>
              {trial && <p className="note" style={{ textAlign: 'left' }}>No payment needed today. Your {plan.trial_days}-day trial starts immediately.</p>}
              <ul style={{ paddingLeft: 18, color: 'var(--muted)', fontSize: 13 }}>{plan?.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export function Welcome() {
  const [sp] = useSearchParams()
  const { cfg } = useSite()
  const ws = sp.get('workspace')
  return (
    <div className="formpage"><div className="wrap">
      <div className="fgrid one"><div className="fcard status-big">
        <div className="ico">✓</div>
        <h2>Your workspace is ready!</h2>
        <p style={{ color: 'var(--muted)' }}>{sp.get('trial') ? `Your ${sp.get('trial')}-day free trial has started.` : 'Your account is active.'} Sign in with:</p>
        <div className="bank" style={{ textAlign: 'left' }}><div><span>Workspace code</span><b>{ws}</b></div><div><span>Username</span><b>owner</b></div><div><span>Password</span><b>the one you just chose</b></div></div>
        <a className="sbtn primary lg block" href="/app/">Open {cfg?.general.siteName || 'the POS'}</a>
      </div></div>
    </div></div>
  )
}
