import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useSite } from './SiteContext.jsx'
import { Logo, Footer } from './Landing.jsx'
import { publicApi, money } from '../shared/http.js'
import { salePrice, endsText, waLink } from './promo.js'
import { track } from './track.js'

// Landing page for ads (Facebook / Instagram / WhatsApp). One goal: get a WhatsApp chat or a free trial.
const PAINS = [['✍️', 'Mistakes', 'Wrong totals and wrong change'], ['🧾', 'Lost bills', 'Pages torn, bills gone'], ['💸', 'Lost money', 'No idea what really sold']]
const GAINS = [
  ['📱', 'Works on any device', 'Phone, tablet or computer. Use what you already have.'],
  ['📶', 'Works offline', 'No internet? Keep selling. It syncs by itself later.'],
  ['📦', 'Stock that counts itself', 'Every sale updates stock. Get an alert before items run out.'],
  ['📈', 'See your real profit', 'Daily and monthly sales and profit, by branch and cashier.'],
  ['🧾', 'Print or share bills', 'Clean receipts with your own logo and shop name.'],
  ['👥', 'Staff and shifts', 'Give cashiers their own login and close the cash drawer each shift.'],
]
const WHO = ['🛒 Retail', '📦 Wholesale', '💊 Pharmacy', '💇 Salons', '🍽️ Food', '🔧 Hardware', '🌾 Farms', '🚚 Distributors', '👗 Fashion', '…and any other business']
const STEPS = [['Sign up', 'Takes about a minute'], ['Add your items', 'Type them in or import'], ['Start selling', 'Ring up your first sale']]
const FAQ = [
  ['Do I have to pay today?', 'No. Your free trial starts straight away and you pay nothing today.'],
  ['Is it hard to learn?', 'No. If you can use WhatsApp, you can use PosCloud. And if you get stuck, message us on WhatsApp.'],
  ['What if my internet goes down?', 'Keep selling. Sales are saved on your device and sync when the internet is back.'],
  ['Will it work for my kind of business?', 'Yes. Any business that sells a product or a service can use it, whatever the industry or size.'],
  ['Can I try it before I decide?', 'Yes. Start the free trial, or chat with us on WhatsApp for a quick demo.'],
]

export default function Offer() {
  const { cfg, error } = useSite()
  const [f, setF] = useState({ name: '', phone: '', biz: '' })
  const [st, setSt] = useState({ busy: false, err: '', done: false })
  useEffect(() => { document.body.classList.add('lp-body'); return () => document.body.classList.remove('lp-body') }, [])
  if (error) return <div className="wrap" style={{ padding: 40 }}><div className="alert bad">{error}</div></div>
  if (!cfg) return <div className="wrap" style={{ padding: 40, color: '#888' }}>Loading…</div>

  const g = cfg.general, promo = cfg.billing.promo, sym = g.currencySymbol
  const open = g.signupOpen
  const wa = waLink(g.whatsapp || '0707000609', 'Hi, I would like a free demo of PosCloud for my business')
  const plans = cfg.plans.filter((p) => !(p.price_monthly === 0 && p.price_yearly === 0))
  const trialDays = Math.max(0, ...cfg.plans.map((p) => p.trial_days || 0))
  const bestPlan = cfg.plans.find((p) => p.popular) || cfg.plans[0]
  const chat = () => track('Contact', { content_name: 'whatsapp_offer' })
  const WaBtn = ({ children, cls = '' }) => wa ? <a href={wa} target="_blank" rel="noreferrer" className={`lp-wa ${cls}`} onClick={chat}><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.5 15.2L2 22l4.9-1.4A10 10 0 1 0 12 2Zm5.8 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-3.7-.9-3.1-1.3-5.1-4.5-5.3-4.7-.1-.2-1.2-1.6-1.2-3s.8-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.1 1 2.1 1.3 2.4 1.5.3.1.4.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.8-.2 1.5Z"/></svg>{children}</a> : null

  async function send(e) {
    e.preventDefault(); setSt({ busy: true, err: '', done: false })
    try {
      await publicApi.post('site/contact', { name: f.name, phone: f.phone, message: `Ad landing page lead. Wants a free demo.${f.biz ? ` Business: ${f.biz}.` : ''}` })
      track('Lead', { content_name: 'offer_form' })
      setSt({ busy: false, err: '', done: true })
    } catch (x) { setSt({ busy: false, err: x.message, done: false }) }
  }

  return (
    <div className="lp">
      <header className="lp-top"><Logo />{wa && <a href={wa} target="_blank" rel="noreferrer" className="lp-mini" onClick={chat}>WhatsApp us</a>}</header>

      <section className="lp-hero">
        {promo && <div className="lp-chip">🎉 {promo.label}: <b>{promo.percent}% off</b> all plans{endsText(promo) ? ` · until ${endsText(promo)}` : ''}</div>}
        <h1>Still writing sales<br /><span>in a book?</span></h1>
        <p className="si">තවමත් පොතේද?</p>
        <p className="lp-sub">PosCloud is a smart POS for <b>any business</b>. Sales, stock and profit on your phone, even offline.</p>
        <div className="lp-cta">
          <WaBtn cls="big">Chat on WhatsApp · free demo</WaBtn>
          {open && <Link to={`/signup?plan=${bestPlan?.id || ''}`} className="lp-trial">{trialDays ? `Start ${trialDays}-day free trial` : 'Get started'}</Link>}
        </div>
        <ul className="lp-ticks"><li>No payment today</li><li>Phone, tablet or computer</li><li>Works offline</li></ul>
        <img className="lp-shot" src="/shots/ph-pos.jpg" width="390" height="844" alt="PosCloud selling screen on a phone" fetchpriority="high" />
      </section>

      <section className="lp-sec lp-pain">
        <h2>Paper costs you more than you think</h2>
        <div className="lp-pains">{PAINS.map(([e, t, s]) => <div key={t}><i>{e}</i><b>{t}</b><span>{s}</span></div>)}</div>
        <div className="lp-better">There is a better way ✓</div>
      </section>

      <section className="lp-sec">
        <h2>Everything your shop needs</h2>
        <div className="lp-gains">{GAINS.map(([e, t, s]) => <div key={t}><i>{e}</i><div><b>{t}</b><span>{s}</span></div></div>)}</div>
        {wa && <div className="lp-mid"><WaBtn>Ask us anything on WhatsApp</WaBtn></div>}
      </section>

      <section className="lp-sec lp-alt">
        <h2>See it in action</h2>
        <div className="lp-shots"><img src="/shots/ph-pos.jpg" alt="Selling" width="390" height="844" /><img src="/shots/ph-dash.jpg" alt="Sales and profit dashboard" width="390" height="844" /></div>
      </section>

      <section className="lp-sec">
        <h2>Made for any business</h2>
        <div className="lp-who">{WHO.map((w) => <span key={w}>{w}</span>)}</div>
      </section>

      <section className="lp-sec lp-alt">
        <h2>Start in 3 easy steps</h2>
        <div className="lp-steps">{STEPS.map(([t, s], i) => <div key={t}><em>{i + 1}</em><b>{t}</b><span>{s}</span></div>)}</div>
      </section>

      <section className="lp-sec" id="lp-plans">
        <h2>Simple pricing</h2>
        {promo && <p className="lp-note">{promo.label}: {promo.percent}% off every plan</p>}
        <div className="lp-plans">{plans.map((p) => {
          const list = p.price_monthly, now = salePrice(list, promo)
          return (
            <div key={p.id} className={`lp-plan ${p.popular ? 'pop' : ''}`}>
              {p.popular && <span className="lp-pop">Most popular</span>}
              <b>{p.name}</b>
              {promo && <s>{money(sym, list)}</s>}
              <div className="lp-price">{money(sym, now)}<small>/month</small></div>
              {p.trial_days > 0 && <em>{p.trial_days}-day free trial</em>}
              {open && <Link to={`/signup?plan=${p.id}&cycle=monthly`} className="lp-pbtn">{p.trial_days > 0 ? 'Start free trial' : 'Get started'}</Link>}
            </div>
          )
        })}</div>
      </section>

      <section className="lp-sec lp-lead" id="lp-form">
        <h2>Want us to show you first?</h2>
        <p>Leave your number. We will message you on WhatsApp with a free demo.</p>
        {st.done ? (
          <div className="lp-ok"><b>Thank you!</b> We will message you shortly.{wa && <><br /><WaBtn cls="big">Or chat with us right now</WaBtn></>}</div>
        ) : (
          <form onSubmit={send}>
            <input required placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" />
            <input required type="tel" inputMode="tel" placeholder="Your WhatsApp number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" />
            <input placeholder="What business do you run? (optional)" value={f.biz} onChange={(e) => setF({ ...f, biz: e.target.value })} />
            {st.err && <div className="alert bad">{st.err}</div>}
            <button className="lp-submit" disabled={st.busy}>{st.busy ? 'Sending…' : 'Send me a free demo'}</button>
          </form>
        )}
      </section>

      <section className="lp-sec">
        <h2>Questions</h2>
        <div className="lp-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>

      <section className="lp-final">
        <h2>Start the new year with a smart POS</h2>
        <div className="lp-cta">
          <WaBtn cls="big">Chat on WhatsApp</WaBtn>
          {open && <Link to="/signup" className="lp-trial">{trialDays ? `Start ${trialDays}-day free trial` : 'Get started'}</Link>}
        </div>
        <p className="lp-call">Or call {g.supportPhone || '07 07 000 609'}</p>
      </section>

      <Footer />
      <div className="lp-bar">
        {wa && <a href={wa} target="_blank" rel="noreferrer" className="lp-wa" onClick={chat}>WhatsApp</a>}
        {open && <Link to="/signup" className="lp-trial">{trialDays ? 'Free trial' : 'Get started'}</Link>}
      </div>
    </div>
  )
}
