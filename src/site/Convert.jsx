import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useSite } from './SiteContext.jsx'
import { publicApi } from '../shared/http.js'
import { waLink } from './promo.js'
import { track } from './track.js'

const WA_PATH = 'M12 2a10 10 0 0 0-8.5 15.2L2 22l4.9-1.4A10 10 0 1 0 12 2Zm5.8 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-3.7-.9-3.1-1.3-5.1-4.5-5.3-4.7-.1-.2-1.2-1.6-1.2-3s.8-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.1 1 2.1 1.3 2.4 1.5.3.1.4.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.8-.2 1.5Z'

export function useWa() {
  const { cfg } = useSite()
  return waLink(cfg?.general.whatsapp || '0707000609', 'Hi, I would like a free demo of PosCloud for my business')
}

export function WaButton({ cls = '', text = 'Chat on WhatsApp', src = 'site' }) {
  const wa = useWa()
  return (
    <a href={wa} target="_blank" rel="noreferrer" className={`wa-btn ${cls}`} onClick={() => track('Contact', { content_name: `whatsapp_${src}` })}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={WA_PATH} /></svg>{text}
    </a>
  )
}

export function Proof() {
  const { cfg } = useSite()
  const trial = Math.max(0, ...cfg.plans.map((p) => p.trial_days || 0))
  const items = [[trial ? `${trial} days` : 'Free', 'free trial, no card'], ['Offline', 'keeps selling anywhere'], ['1 minute', 'to get started'], ['Any', 'business, any industry']]
  return <section className="proof">{items.map(([b, s]) => <div key={b}><b>{b}</b><span>{s}</span></div>)}</section>
}

export function Pain() {
  return (
    <section className="pain">
      <h2>Still writing sales <span>in a book?</span></h2>
      <p>Paper costs you more than you think.</p>
      <div className="pain-grid">
        {[['✍️', 'Mistakes', 'Wrong totals and wrong change, every single day.'], ['🧾', 'Lost bills', 'Pages torn, bills gone, no proof of what you sold.'], ['💸', 'Lost money', 'No idea what really sold or what you really earned.']].map(([e, t, s]) => <div key={t}><i>{e}</i><b>{t}</b><span>{s}</span></div>)}
      </div>
      <div className="better">There is a better way ✓</div>
    </section>
  )
}

const GAINS = [
  ['📱', 'Works on any device', 'Phone, tablet or computer. Use what you already have.'],
  ['📶', 'Works offline', 'No internet? Keep selling. It syncs by itself later.'],
  ['📦', 'Stock that counts itself', 'Every sale updates stock, with alerts before items run out.'],
  ['📈', 'See your real profit', 'Daily and monthly sales and profit, by branch and cashier.'],
  ['🧾', 'Print or share bills', 'Clean receipts with your own logo and business name.'],
  ['👥', 'Staff and shifts', 'Cashiers get their own login, and the cash drawer closes each shift.'],
]
export function Gains() {
  const { cfg } = useSite()
  return (
    <section className="sec">
      <h2 className="sec-title">Everything your business needs, in one app</h2>
      <p className="sec-sub">No training. No special hardware. If you can use WhatsApp, you can use PosCloud.</p>
      <div className="gains">{GAINS.map(([e, t, s]) => <div key={t}><i>{e}</i><b>{t}</b><span>{s}</span></div>)}</div>
      <div className="gains-cta">{cfg.general.signupOpen && <Link to="/signup" className="sbtn primary lg">Start free trial</Link>}</div>
    </section>
  )
}

export function Lead() {
  const [f, setF] = useState({ name: '', phone: '', biz: '' })
  const [st, setSt] = useState({ busy: false, err: '', done: false })
  async function send(e) {
    e.preventDefault(); setSt({ busy: true, err: '', done: false })
    try {
      await publicApi.post('site/contact', { name: f.name, phone: f.phone, message: `Website lead. Wants a free demo.${f.biz ? ` Business: ${f.biz}.` : ''}` })
      track('Lead', { content_name: 'home_form' })
      setSt({ busy: false, err: '', done: true })
    } catch (x) { setSt({ busy: false, err: x.message, done: false }) }
  }
  return (
    <section className="lead" id="demo">
      <div>
        <h2>Want us to show you <span>first?</span></h2>
        <p>Leave your WhatsApp number. We will message you with a free demo built around your business.</p>
        <ul><li>Free demo, no obligation</li><li>We reply within minutes</li><li>We help you set everything up</li></ul>
      </div>
      {st.done ? (
        <div className="lead-ok"><b>Thank you!</b> We will message you shortly.<br /><WaButton cls="lg" text="Or chat with us right now" src="lead_done" /></div>
      ) : (
        <form onSubmit={send}>
          <h3>Get your free demo</h3>
          <input required placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" />
          <input required type="tel" inputMode="tel" placeholder="Your WhatsApp number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" />
          <input placeholder="What business do you run? (optional)" value={f.biz} onChange={(e) => setF({ ...f, biz: e.target.value })} />
          {st.err && <div className="alert bad">{st.err}</div>}
          <button className="lead-submit" disabled={st.busy}>{st.busy ? 'Sending…' : 'Send me a free demo'}</button>
        </form>
      )}
    </section>
  )
}

// Product demo videos (recorded walkthrough: sign up, sell, see profit). Loaded only when played.
export function DemoVideos() {
  const { cfg } = useSite()
  const [kind, setKind] = useState('desktop')
  const trial = Math.max(0, ...cfg.plans.map((p) => p.trial_days || 0))
  return (
    <section className="sec demo" id="demo-video">
      <div className="demo-row">
        <div className="demo-text">
          <h2 className="sec-title">See PosCloud in action</h2>
          <p className="sec-sub">One minute: sign up, sell and see your profit. Choose phone or computer.</p>
          <ul className="demo-points">
            <li>1. Sign up free in one minute</li>
            <li>2. Add your items and start selling</li>
            <li>3. Sell in seconds on any device</li>
            <li>4. See your sales and profit</li>
          </ul>
          <div className="toggle demo-tabs">
            <button className={kind === 'desktop' ? 'on' : ''} onClick={() => setKind('desktop')}>💻 On a computer</button>
            <button className={kind === 'mobile' ? 'on' : ''} onClick={() => setKind('mobile')}>📱 On a phone</button>
          </div>
          {cfg.general.signupOpen && <div className="demo-cta"><Link to="/signup" className="sbtn primary lg">{trial ? `Start ${trial}-day free trial` : 'Get started'}</Link></div>}
        </div>
        <div className="demo-media">
          <div className={`demo-frame ${kind}`}>
            <video key={kind} controls controlsList="nodownload noplaybackrate" disablePictureInPicture onContextMenu={(e) => e.preventDefault()} playsInline preload="none" poster={`/demo/poster-${kind}.jpg`} onPlay={() => track('ViewContent', { content_name: `demo_video_${kind}` })}>
              <source src={`/demo/poscloud-demo-${kind}.mp4`} type="video/mp4" />
            </video>
          </div>
        </div>
      </div>
    </section>
  )
}
