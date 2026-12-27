import React, { Suspense, lazy, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, Link, useLocation } from 'react-router-dom'
import { trackPage, hit, initClicks } from './track.js'
import '@fontsource-variable/plus-jakarta-sans'
import './site.css'
import { SiteProvider, useSite } from './SiteContext.jsx'
import Landing, { Header, Footer, Logo } from './Landing.jsx'
import Signup, { Welcome } from './Signup.jsx'
import Checkout from './Checkout.jsx'
import Offer from './Offer.jsx'
import { publicApi } from '../shared/http.js'

const Admin = lazy(() => import('../admin/AdminApp.jsx'))

function Contact() {
  const { cfg } = useSite()
  const [f, setF] = useState({ name: '', email: '', phone: '', message: '' })
  const [state, setState] = useState({ busy: false, err: '', done: false })
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })
  async function submit(e) {
    e.preventDefault(); setState({ busy: true, err: '', done: false })
    try { await publicApi.post('site/contact', f); setState({ busy: false, err: '', done: true }) } catch (x) { setState({ busy: false, err: x.message, done: false }) }
  }
  return (
    <><Header />
      <div className="wrap" style={{ padding: '30px 20px' }}>
        <div className="fgrid one"><form className="fcard" onSubmit={submit}>
          <h2>Contact us</h2>
          <p style={{ color: 'var(--muted)' }}>{cfg?.general.supportEmail && <>Email <a href={`mailto:${cfg.general.supportEmail}`}>{cfg.general.supportEmail}</a>. </>}{cfg?.general.supportPhone && <>Call {cfg.general.supportPhone}. </>}Or send us a message:</p>
          {state.done ? <div className="alert ok">Thanks! We will get back to you shortly.</div> : <>
            <div className="two"><label className="fld"><span>Name</span><input required value={f.name} onChange={up('name')} /></label><label className="fld"><span>Email</span><input required type="email" value={f.email} onChange={up('email')} /></label></div>
            <label className="fld"><span>Phone (optional)</span><input value={f.phone} onChange={up('phone')} /></label>
            <label className="fld"><span>Message</span><textarea required rows={5} value={f.message} onChange={up('message')} /></label>
            {state.err && <div className="alert bad">{state.err}</div>}
            <button className="sbtn primary block" disabled={state.busy}>{state.busy ? 'Sending…' : 'Send message'}</button></>}
        </form></div>
      </div><Footer /></>
  )
}

function Legal({ kind }) {
  const { cfg } = useSite()
  const text = cfg?.general[kind === 'terms' ? 'termsText' : 'privacyText']
  return (<><Header /><div className="wrap" style={{ padding: '30px 20px', maxWidth: 800 }}><h1>{kind === 'terms' ? 'Terms of service' : 'Privacy policy'}</h1><div style={{ whiteSpace: 'pre-wrap', color: '#444' }}>{text || 'Not published yet.'}</div></div><Footer /></>)
}

function NotFound() {
  return <div className="wrap" style={{ padding: 80, textAlign: 'center' }}><Logo /><h2>Page not found</h2><Link to="/" className="sbtn primary">Home</Link></div>
}

function PageViews() {
  const { pathname } = useLocation()
  const first = React.useRef(true)
  React.useEffect(() => {
    if (pathname.startsWith('/admin')) return
    initClicks()
    // the Meta Pixel sends its own first PageView when it starts; every later route change is sent here
    if (first.current) { first.current = false; hit('pageview') } else trackPage()
  }, [pathname])
  return null
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <SiteProvider>
        <PageViews />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/pricing" element={<Landing />} />
          <Route path="/start" element={<Offer />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/checkout/:token" element={<Checkout />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/admin/*" element={<Suspense fallback={<div style={{ padding: 40 }}>Loading…</div>}><Admin /></Suspense>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </SiteProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
