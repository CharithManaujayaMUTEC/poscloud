import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../pos/components/Icon.jsx'
import { useSite } from './SiteContext.jsx'
import { money } from '../shared/http.js'

export function Logo({ light }) {
  const { cfg } = useSite()
  const g = cfg?.general
  return (
    <Link to="/" className="logo" style={light ? { color: '#fff' } : undefined}>
      {g?.logo ? <img src={g.logo} alt={g.siteName} /> : <><i><Icon name="store" size={20} strokeWidth={2} /></i>{g?.siteName || ''}</>}
    </Link>
  )
}

export function Header() {
  const [open, setOpen] = useState(false)
  const { cfg } = useSite()
  return (
    <header className="hdr">
      <div className="wrap">
        <Logo />
        <nav className={`navpill ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
          <a href="/#features">Product</a><a href="/#pricing">Pricing</a><a href="/#how">How it works</a><a href="/#faq">FAQ</a><Link to="/contact">Contact</Link>
        </nav>
        {cfg?.general.signupOpen && <Link to="/signup" className="sbtn" style={{ marginLeft: 'auto' }}>Get started</Link>}
        <a href="/app/" className="sbtn primary">Login <Icon name="back" size={14} className="flip" /></a>
        <button className="burger" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
      </div>
    </header>
  )
}

export function Footer() {
  const { cfg } = useSite()
  if (!cfg) return null
  const g = cfg.general
  return (
    <footer className="ftr">
      <div className="wrap">
        <div className="cols">
          <div><Logo light /><p style={{ maxWidth: 300 }}>{cfg.site.footer.text}</p></div>
          <div><h4>Product</h4><a href="/#features">Features</a><a href="/#pricing">Pricing</a><a href="/#faq">FAQ</a></div>
          <div><h4>Account</h4><a href="/app/">Sign in</a><Link to="/signup">Create workspace</Link></div>
          <div><h4>Contact</h4>{g.supportEmail && <a href={`mailto:${g.supportEmail}`}>{g.supportEmail}</a>}{g.supportPhone && <a href={`tel:${g.supportPhone}`}>{g.supportPhone}</a>}<Link to="/contact">Send a message</Link>{g.address && <span style={{ display: 'block', marginTop: 6 }}>{g.address}</span>}</div>
        </div>
        <div className="copy">© {new Date().getFullYear()} {g.siteName}. All rights reserved.{g.termsText && <> · <Link to="/terms" style={{ display: 'inline' }}>Terms</Link></>}{g.privacyText && <> · <Link to="/privacy" style={{ display: 'inline' }}>Privacy</Link></>}</div>
      </div>
    </footer>
  )
}

// Splits "Run your shop from one smart POS." and highlights the configured phrase.
function Highlight({ text, phrase }) {
  const i = phrase ? text.indexOf(phrase) : -1
  if (i < 0) return text
  return <>{text.slice(0, i)}<span className="hl">{phrase}</span>{text.slice(i + phrase.length)}</>
}

export function Pricing({ compact }) {
  const { cfg } = useSite()
  const nav = useNavigate()
  const [cycle, setCycle] = useState('monthly')
  const sym = cfg.general.currencySymbol
  const yearlySave = cfg.plans.some((p) => p.price_yearly > 0 && p.price_yearly < p.price_monthly * 12)
  return (
    <>
      <div style={{ textAlign: 'center' }}>
        <div className="toggle">
          <button className={cycle === 'monthly' ? 'on' : ''} onClick={() => setCycle('monthly')}>Monthly</button>
          <button className={cycle === 'yearly' ? 'on' : ''} onClick={() => setCycle('yearly')}>Yearly{yearlySave ? ' · save' : ''}</button>
        </div>
      </div>
      <div className="price-grid">
        {cfg.plans.map((p) => {
          const price = cycle === 'yearly' ? p.price_yearly : p.price_monthly
          const free = p.price_monthly === 0 && p.price_yearly === 0
          return (
            <div key={p.id} className={`pcard ${p.popular ? 'pop' : ''}`}>
              {p.popular && <span className="tag">Most Popular</span>}
              <h3>{p.name}</h3><div className="tg">{p.tagline}</div>
              <div className="amount">{free ? 'Free' : money(sym, price)}{!free && <small> /{cycle === 'yearly' ? 'year' : 'month'}</small>}</div>
              {p.trial_days > 0 && !free && <small style={{ opacity: .8 }}>{p.trial_days}-day free trial</small>}
              <ul>{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
              <button className={`sbtn block ${p.popular ? 'primary' : ''}`} disabled={!cfg.general.signupOpen}
                onClick={() => nav(`/signup?plan=${p.id}&cycle=${cycle}`)}>
                {free ? 'Get started' : p.trial_days > 0 ? 'Start free trial' : 'Subscribe'}
              </button>
            </div>
          )
        })}
      </div>
      {!compact && cfg.billing.taxPercent > 0 && <p className="note">{cfg.billing.taxLabel} of {cfg.billing.taxPercent}% is added at checkout.</p>}
    </>
  )
}

export default function Landing() {
  const { cfg, error } = useSite()
  if (error) return <div className="wrap" style={{ padding: 60 }}><div className="alert bad">{error}</div></div>
  if (!cfg) return <div className="wrap" style={{ padding: 60, color: '#888' }}>Loading…</div>
  const s = cfg.site
  const bars = [38, 62, 48, 80, 58, 92, 70]
  return (
    <>
      <Header />
      <div className="wrap">
        <section className="hero dark">
          <div className="hero-in">
            <div>
              <span className="badge">{s.hero.badge}</span>
              <h1><Highlight text={s.hero.title} phrase={s.hero.highlight} /></h1>
              <p>{s.hero.subtitle}</p>
              <div className="row">
                {cfg.general.signupOpen && <Link to="/signup" className="sbtn primary lg">{s.hero.primaryCta}</Link>}
                <a href="#pricing" className="sbtn ghost-light lg">{s.hero.secondaryCta}</a>
              </div>
            </div>
            <div className="mock">
              <div className="mock-win">
                <div className="mock-bar"><i /><i /><i /></div>
                <div className="mock-grid">
                  <div className="mock-card"><small>Today's sales</small><b>{cfg.general.currencySymbol} 84,250</b></div>
                  <div className="mock-card"><small>Orders</small><b>126</b></div>
                  <div className="mock-card"><small>Profit</small><b>{cfg.general.currencySymbol} 21,900</b></div>
                </div>
                <div className="mock-bars">{bars.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
              </div>
              <div className="mock-float" style={{ left: -18, bottom: 24 }}><small>Offline mode</small>Sales saved · syncing</div>
              <div className="mock-float" style={{ right: -10, top: -18 }}><small>Low stock</small>Basmati rice · 4 kg</div>
            </div>
          </div>
        </section>

        <div className="trust"><span>{s.trust.label}</span>{s.trust.names.map((n) => <span key={n}>{n}</span>)}</div>

        <section className="stats" id="trust">
          <div>
            <h2><Highlight text={s.stats.title} phrase={s.stats.highlight} /></h2>
            <p>{s.stats.text}</p>
            <a href="#how" className="sbtn primary">{s.stats.button}</a>
          </div>
          <div className="stat-cards">{s.stats.items.slice(0, 4).map((i) => <div key={i.label} className="stat-card"><b>{i.value}</b><small>{i.label}</small></div>)}</div>
        </section>

        <section className="sec" id="pricing">
          <h2 className="sec-title">{s.pricing.title}</h2>
          <p className="sec-sub">{s.pricing.text}</p>
          <Pricing />
        </section>

        <section className="sec" id="features">
          <div className="feat">
            <div>
              <span className="eyebrow"><i />{s.features.eyebrow}</span>
              <h2>{s.features.title}</h2>
              <p>{s.features.text}</p>
              {cfg.general.signupOpen && <Link to="/signup" className="sbtn primary">Get started</Link>}
            </div>
            <div className="flist">
              {s.features.items.map((f) => (
                <div className="fitem" key={f.title}>
                  <div className="fico"><Icon name={f.icon} size={24} /></div>
                  <div><b>{f.title}</b><span>{f.text}</span></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="sec" id="how">
          <h2 className="sec-title">{s.steps.title}</h2>
          <div className="steps">{s.steps.items.map((x, i) => <div className="step" key={x.title}><i>{i + 1}</i><b>{x.title}</b><span>{x.text}</span></div>)}</div>
        </section>

        {s.testimonials.length > 0 && (
          <section className="sec">
            <h2 className="sec-title">Loved by shop owners</h2>
            <div className="testis">{s.testimonials.map((t) => <div className="testi" key={t.name}><p>“{t.text}”</p><b>{t.name}</b><small>{t.role}</small></div>)}</div>
          </section>
        )}

        {s.faq.length > 0 && (
          <section className="sec" id="faq">
            <h2 className="sec-title">Frequently asked questions</h2>
            <div className="faq">{s.faq.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
          </section>
        )}

        <section className="cta dark">
          <h2>{s.cta.title}</h2><p>{s.cta.text}</p>
          <Link to="/signup" className="sbtn primary lg">{s.cta.button}</Link>
        </section>
      </div>
      <Footer />
    </>
  )
}
