import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../pos/components/Icon.jsx'
import { useSite } from './SiteContext.jsx'
import { money } from '../shared/http.js'
import { track, trackEngagement } from './track.js'
import { salePrice, endsText, waLink } from './promo.js'
import { WaButton, Proof, Pain, Gains, Lead, DemoVideos } from './Convert.jsx'

function useCleanLogo(src, on) {
  const [out, setOut] = useState(src)
  useEffect(() => {
    setOut(src)
    if (!on || !src) return
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight
        const x = c.getContext('2d'); x.drawImage(im, 0, 0)
        const d = x.getImageData(0, 0, c.width, c.height), px = d.data
        for (let i = 0; i < px.length; i += 4) {
          const m = Math.min(px[i], px[i + 1], px[i + 2])
          if (m > 214) { const k = Math.max(0, (252 - m) / 38); px[i + 3] = Math.min(px[i + 3], Math.round(k * 255)) }
        }
        x.putImageData(d, 0, 0); setOut(c.toDataURL('image/png'))
      } catch { /* keep original */ }
    }
    im.src = src
  }, [src, on])
  return out
}

export function Logo({ light }) {
  const { cfg } = useSite()
  const g = cfg?.general
  const raw = g?.logo || '/logo.png'
  const img = useCleanLogo(raw, !light)
  return (
    <Link to="/" className="logo" style={light ? { color: '#fff' } : undefined}>
      {raw ? <img src={img} alt={g?.siteName || 'PosCloud'} /> : <><i><Icon name="store" size={20} strokeWidth={2} /></i>{g?.siteName || ''}</>}
    </Link>
  )
}

export function PromoBar() {
  const { cfg } = useSite()
  const p = cfg?.billing.promo
  if (!p || !cfg.general.signupOpen) return null
  return (
    <div className="promobar"><span>🎉 <b>{p.label}</b> · {p.percent}% off every plan{endsText(p) ? ` · until ${endsText(p)}` : ''}</span><Link to="/signup">Claim offer</Link></div>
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
          <a href="/#features">Product</a><a href="/#pricing">Pricing</a><a href="/#nodev">How it works</a><a href="/#faq">FAQ</a><Link to="/contact">Contact</Link>
        </nav>
        {cfg?.general.signupOpen && <Link to="/signup" className="sbtn" style={{ marginLeft: 'auto' }}>Get started</Link>}
        <a href="/app/" className="sbtn primary">Login <Icon name="back" size={14} className="flip" /></a>
        <button className="burger" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
      </div>
    </header>
  )
}

export function Notice({ text }) {
  const lines = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean)
  if (!lines.length) return null
  return (
    <div className="notice"><b>Please note before you buy</b><ul>{lines.map((x) => <li key={x}>{x}</li>)}</ul></div>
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
          <div><Logo light /><p style={{ maxWidth: 300 }}>{cfg.site.footer.text}</p>{cfg.site.company?.enabled && cfg.site.company.url && <p style={{ marginTop: 10 }}>A product of <a style={{ display: 'inline', color: '#fff' }} href={cfg.site.company.url} target="_blank" rel="noreferrer">{cfg.site.company.name}</a></p>}</div>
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
          const sale = !free && cfg.billing.promo
          return (
            <div key={p.id} className={`pcard ${p.popular ? 'pop' : ''}`}>
              {p.popular && <span className="tag">Most Popular</span>}
              {sale && <span className="off">-{sale.percent}%</span>}
              <h3>{p.name}</h3><div className="tg">{p.tagline}</div>
              {sale && <div className="was">{money(sym, price)}</div>}
              <div className="amount">{free ? 'Free' : money(sym, salePrice(price, sale))}{!free && <small> /{cycle === 'yearly' ? 'year' : 'month'}</small>}</div>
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

const photo = (id, w = 700) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`
const PHOTOS = [
  { id: '1604719312566-8912e9227c6a', label: 'Groceries & supermarkets', icon: 'boxes' },
  { id: '1556742049-0cfed4f6a45d', label: 'Retail & boutiques', icon: 'cart' },
  { id: '1528698827591-e19ccd7bc23d', label: 'Corner shops & cafes', icon: 'store' },
]
const SIZES = [
  { t: 'Small shops', s: 'Sell faster, stop the guesswork', icon: 'cart' },
  { t: 'Growing businesses', s: 'More staff, more branches, one view', icon: 'trend' },
  { t: 'Large chains', s: 'Control stock and profit everywhere', icon: 'store' },
]
const INDUSTRIES = [
  ['🛍️', 'Retail shops'], ['🏭', 'Wholesale'], ['💊', 'Pharmacies'], ['✂️', 'Salons & spas'], ['🍽️', 'Food & cafes'],
  ['🔧', 'Hardware'], ['👗', 'Fashion'], ['📱', 'Electronics'], ['🥖', 'Bakeries'], ['🚚', 'Distributors'],
  ['🌾', 'Farms'], ['🐟', 'Fisheries'], ['📚', 'Stationery'], ['🧰', 'Services'], ['🏪', 'Traders'], ['➕', 'And more'],
]
const hideBroken = (e) => { e.currentTarget.closest('.ph-card')?.remove() }

const BARS = [38, 52, 44, 66, 58, 80, 72, 94]
const ITEMS = [['🥭', 'Mango', 150], ['🍚', 'Rice', 280], ['🥛', 'Milk', 180], ['🍞', 'Bread', 120], ['🥚', 'Eggs', 45], ['🧴', 'Soap', 95]]
const Laptop = ({ cls, src, alt }) => (
  <div className={`dz-lap ${cls}`}>
    <div className="dz-lid"><i className="dz-cam" /><img src={src} alt={alt} loading="eager" /></div>
    <div className="dz-base" />
  </div>
)
const Phone = ({ cls, src, alt }) => (
  <div className={`dz-ph ${cls}`}><div className="dz-ph-in"><i className="dz-isl" /><img src={src} alt={alt} /></div></div>
)
function DeviceMock() {
  return (
    <div className="dz" aria-label="PosCloud dashboard on desktop, tablets and phone">
      <div className="dz-glow" />
      <div className="dz-mon">
        <div className="dz-lid"><i className="dz-cam" /><img src="/shots/dash.jpg" alt="Dashboard" /></div>
        <div className="dz-chin"><i /></div>
        <div className="dz-neck" /><div className="dz-foot" />
      </div>
      <div className="dz-tab dz-tl"><div className="dz-tab-in"><i className="dz-cam" /><img src="/shots/tab.jpg" alt="POS on tablet" /></div></div>
      <div className="dz-tab dz-tr"><div className="dz-tab-in"><i className="dz-cam" /><img src="/shots/ptab.jpg" alt="Dashboard on tablet" /></div></div>
      <div className="dz-table" />
      <Phone cls="dz-pc" src="/shots/ph-dash.jpg" alt="Dashboard on phone" />
      <div className="gchip c1"><i>▲</i><div><small>Sales</small><b>+12%</b></div></div>
      <div className="gchip c2"><i>✓</i><div><small>Offline</small><b>Synced</b></div></div>
    </div>
  )
}

function ShopIllustration() {
  const f = (c) => ({ fill: c })
  const stripes = [0, 1, 2, 3, 4, 5, 6, 7]
  return (
    <svg className="shop-svg" viewBox="0 0 520 420" role="img" aria-label="A shop with a point of sale counter">
      <ellipse cx="260" cy="392" rx="230" ry="14" style={f('rgba(0,0,0,.28)')} />
      <rect x="70" y="140" width="380" height="250" rx="14" style={f('#f4f1ff')} />
      <rect x="70" y="140" width="380" height="250" rx="14" style={{ fill: 'none', stroke: '#d9d2fb', strokeWidth: 2 }} />
      {stripes.map((i) => (
        <g key={i}>
          <rect x={60 + i * 50} y="92" width="50" height="52" style={f(i % 2 ? '#ffffff' : 'var(--brand)')} />
          <path d={`M${60 + i * 50} 144 a25 25 0 0 0 50 0z`} style={f(i % 2 ? '#ffffff' : 'var(--brand)')} />
        </g>
      ))}
      <rect x="60" y="80" width="400" height="16" rx="8" style={f('#2a1f6e')} />
      <rect x="200" y="36" width="120" height="34" rx="10" style={f('#2a1f6e')} />
      <text x="260" y="59" textAnchor="middle" style={{ fill: '#fff', font: '800 17px Plus Jakarta Sans, sans-serif', letterSpacing: '.12em' }}>OPEN</text>
      {/* shelves with jars */}
      <rect x="96" y="190" width="150" height="150" rx="10" style={f('#ffffff')} />
      {[0, 1].map((r) => (
        <g key={r}>
          <rect x="104" y={236 + r * 62} width="134" height="6" rx="3" style={f('#cfc6f7')} />
          {['#e8590c', '#2f9e44', '#f59f00', '#c92a2a', '#6d3ff2'].map((c, i) => (
            <g key={c}><rect x={110 + i * 26} y={206 + r * 62} width="20" height="30" rx="5" style={f(c)} /><rect x={113 + i * 26} y={201 + r * 62} width="14" height="7" rx="2" style={f('#2a1f6e')} /></g>
          ))}
        </g>
      ))}
      {/* counter + POS terminal */}
      <rect x="270" y="290" width="160" height="100" rx="8" style={f('#2a1f6e')} />
      <rect x="262" y="280" width="176" height="16" rx="8" style={f('#6d3ff2')} />
      <rect x="318" y="206" width="84" height="64" rx="8" style={f('#14122e')} />
      <rect x="324" y="212" width="72" height="46" rx="4" style={f('#ffffff')} />
      <rect x="330" y="220" width="40" height="5" rx="2.5" style={f('#cfc6f7')} />
      <rect x="330" y="231" width="58" height="5" rx="2.5" style={f('#e6e1fb')} />
      <rect x="330" y="242" width="30" height="8" rx="3" style={f('var(--brand)')} />
      <path d="M352 270h16l6 10h-28z" style={f('#14122e')} />
      <rect x="284" y="262" width="22" height="18" rx="3" style={f('#f59f00')} />
      {/* sacks at the front */}
      <path d="M96 392c-10-28-6-52 14-62 8 6 24 6 32 0 20 10 24 34 14 62z" style={f('#e9c98e')} />
      <path d="M150 392c-8-22-4-42 12-50 7 5 19 5 26 0 16 8 19 28 11 50z" style={f('#d7b072')} />
      <circle cx="458" cy="150" r="5" style={f('#a78bff')} /><circle cx="52" cy="210" r="4" style={f('#a78bff')} />
    </svg>
  )
}

export default function Landing() {
  const { cfg, error } = useSite()
  useEffect(() => {
    if (!cfg) return
    const els = [...document.querySelectorAll('.sec, .stats, .photos, .sizes, .cta, .company')]
    els.forEach((e) => e.classList.add('rv'))
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return }
    const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target) } }), { threshold: 0.08 })
    els.forEach((e) => io.observe(e))
    const t = setTimeout(() => els.forEach((e) => e.classList.add('in')), 4000)
    return () => { io.disconnect(); clearTimeout(t) }
  }, [cfg])
  useEffect(() => { if (!cfg) return; const t = setTimeout(() => { stop = trackEngagement() }, 600); let stop = () => {}; return () => { clearTimeout(t); stop() } }, [cfg])
  if (error) return <div className="wrap" style={{ padding: 60 }}><div className="alert bad">{error}</div></div>
  if (!cfg) return <div className="wrap" style={{ padding: 60, color: '#888' }}>Loading…</div>
  const s = cfg.site
  return (
    <>
      <div className="bgfx" aria-hidden="true"><span /><span /><span /><span /></div>
      <PromoBar />
      <Header />
      <div className="wrap">
        <section className="hero">
          <div className="hero-in">
            <div>
              {!cfg.billing.promo && <span className="badge">{s.hero.badge}</span>}
              <h1><Highlight text={s.hero.title} phrase={s.hero.highlight} /></h1>
              <p>{s.hero.subtitle}</p>
              {s.hero.points?.length > 0 && <div className="hero-chips">{s.hero.points.map((x) => <span key={x}>{x}</span>)}</div>}
              <div className="row">
                {cfg.general.signupOpen && <Link to="/signup" className="sbtn primary lg">{s.hero.primaryCta}</Link>}
                <WaButton cls="lg" text="Chat on WhatsApp" src="hero" />
                <a href="#demo-video" className="sbtn ghost-light lg">▶ Watch demo</a>
              </div>
            </div>
            <div className="mock">
              {s.hero.image ? <img className="hero-img" src={s.hero.image} alt="" /> : <DeviceMock />}
              {cfg.billing.promo && <div className="off-burst"><b>{cfg.billing.promo.percent}%</b><span>OFF</span></div>}
            </div>
          </div>
        </section>

        <Proof />
        <DemoVideos />
        <Pain />

        <section className="photos" aria-label="Built for every kind of shop">
          {PHOTOS.map((p) => (
            <figure className="ph-card" key={p.id}>
              <img src={photo(p.id)} alt={p.label} loading="lazy" onError={hideBroken} />
              <figcaption><i><Icon name={p.icon} size={18} /></i>{p.label}</figcaption>
            </figure>
          ))}
        </section>

        <section className="sizes" aria-label="For every business">
          <h2>Every business deserves a POS</h2>
          <div className="any-card">
            <div className="any-head"><b>Any business. Any industry.</b><span>If you sell a product or a service, PosCloud fits.</span></div>
            <div className="any-grid">{INDUSTRIES.map(([e, t]) => <span className="any-chip" key={t}><i>{e}</i>{t}</span>)}</div>
          </div>
          <div className="sz-grid">
            {SIZES.map((x) => <div className="sz" key={x.t}><i><Icon name={x.icon} size={26} /></i><b>{x.t}</b><span>{x.s}</span></div>)}
          </div>
        </section>

        {s.trust.names.length > 0 && <div className="trust"><span>{s.trust.label}</span>{s.trust.names.map((n) => <span key={n}>{n}</span>)}</div>}

        {s.stats.items.length > 0 && <section className="stats" id="trust">
          <div>
            <h2><Highlight text={s.stats.title} phrase={s.stats.highlight} /></h2>
            <p>{s.stats.text}</p>
            <a href="#how" className="sbtn primary">{s.stats.button}</a>
          </div>
          <div className="stat-cards">{s.stats.items.slice(0, 4).map((i) => <div key={i.label} className="stat-card"><b>{i.value}</b><small>{i.label}</small></div>)}</div>
        </section>}

        {s.nodev?.items?.length > 0 && (
          <section className="sec" id="nodev">
            <div className="nodev-head">
              <span className="eyebrow"><i />{s.nodev.eyebrow}</span>
              <h2 className="sec-title"><Highlight text={s.nodev.title} phrase={s.nodev.highlight} /></h2>
              {s.nodev.text && <p className="sec-sub">{s.nodev.text}</p>}
            </div>
            <div className="nodev-grid">{s.nodev.items.map((x, i) => (
              <div className="nodev-card" key={x.title}><div className="fico"><Icon name={x.icon} size={24} /></div><small>Step {i + 1}</small><b>{x.title}</b><span>{x.text}</span></div>
            ))}</div>
          </section>
        )}

        <section className="sec" id="pricing">
          <h2 className="sec-title">{s.pricing.title}</h2>
          {s.pricing.text && <p className="sec-sub">{s.pricing.text}</p>}
          <Pricing />
        </section>

        <section className="sec" id="features">
          <div className="feat">
            <div>
              <span className="eyebrow"><i />{s.features.eyebrow}</span>
              <h2>{s.features.title}</h2>
              {s.features.text && <p>{s.features.text}</p>}
              <img className="feat-photo" src={photo('1556740738-b6a63e27c4df', 800)} alt="Cashier using a tablet POS" loading="lazy" onError={(e) => e.currentTarget.remove()} />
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

        {s.steps?.items?.length > 0 && (
          <section className="sec" id="how">
            {s.steps.title && <h2 className="sec-title">{s.steps.title}</h2>}
            <div className="steps">{s.steps.items.map((x, i) => <div className="step" key={x.title}><i>{i + 1}</i><b>{x.title}</b><span>{x.text}</span></div>)}</div>
          </section>
        )}

        <Gains />

        {s.testimonials?.length > 0 && (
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

        <Lead />

        {s.company?.enabled && s.company.name && (
          <section className="sec" id="company">
            <div className="company">
              <div>
                <span className="eyebrow"><i />{s.company.eyebrow}</span>
                <h2><Highlight text={s.company.title} phrase={s.company.highlight} /></h2>
                <p>{s.company.text}</p>
                <div className="row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  {s.company.url && <a className="sbtn primary" href={s.company.url} target="_blank" rel="noreferrer">{s.company.button}</a>}
                  {s.company.email && <a className="sbtn" href={`mailto:${s.company.email}`}>{s.company.email}</a>}
                </div>
              </div>
              {s.company.services?.length > 0 && <ul className="company-list">{s.company.services.map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          </section>
        )}

        <section className="cta dark">
          <h2>{s.cta.title}</h2>{s.cta.text && <p>{s.cta.text}</p>}
          <div className="row2"><Link to="/signup" className="sbtn primary lg">{s.cta.button}</Link><WaButton cls="lg" text="Chat on WhatsApp" src="cta" /></div>
          <p className="call">Or call {cfg.general.supportPhone || '07 07 000 609'}</p>
        </section>
      </div>
      <Footer />
      <StickyCta />
    </>
  )
}

// Mobile: one thumb-reach bar that keeps the sign-up (and WhatsApp) one tap away.
function StickyCta() {
  const { cfg } = useSite()
  if (!cfg?.general.signupOpen) return null
  const p = cfg.billing.promo
  const wa = waLink(cfg.general.whatsapp || '0707000609', 'Hi, I would like a free demo of PosCloud for my business')
  return (
    <div className="sticky-cta">
      <Link to="/signup" className="sbtn primary lg">{p ? `Start now · ${p.percent}% off` : 'Get started'}</Link>
      {wa && <a href={wa} className="wa" target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp" onClick={() => track('Contact', { content_name: 'whatsapp_sticky' })}>WhatsApp</a>}
    </div>
  )
}
