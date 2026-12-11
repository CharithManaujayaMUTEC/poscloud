import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { DEFAULT_BRANDING, getBranding, saveBrandingLocal, applyBranding, refreshBranding } from '../lib/branding.js'
import { PageHead, Field, Banner } from '../components/ui.jsx'
import DocHeader from '../components/DocHeader.jsx'
import { useAuth } from '../lib/auth.jsx'

const SWATCHES = ['#2f8a4f', '#0f766e', '#2563eb', '#6d3ff2', '#c026d3', '#e11d48', '#ea580c', '#ca8a04', '#334155']
const BG_MODES = [['pattern', 'Spice pattern'], ['plain', 'Plain white'], ['color', 'Solid colour'], ['image', 'Your picture']]

// Resize in the browser; PNG output keeps a logo's transparent background.
function readImage(file, maxSide, type = 'image/png') {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Choose an image file'))
    const r = new FileReader()
    r.onerror = () => reject(new Error('Could not read the file'))
    r.onload = () => {
      if (file.type === 'image/svg+xml') return resolve(r.result)
      const img = new Image()
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL(type, 0.85))
      }
      img.onerror = () => reject(new Error('Not a valid image'))
      img.src = r.result
    }
    r.readAsDataURL(file)
  })
}

const SAMPLE = {
  receipt_no: 'R-0001', created_at: new Date().toISOString(), cashier: 'Cashier',
  items: [{ name: 'Sample item', qty: 2, unit: 'kg', unit_price: 250, line_total: 500 }, { name: 'Another item', qty: 1, unit: 'pc', unit_price: 120, line_total: 120 }],
  subtotal: 620, discount: 0, total: 620, payment_method: 'cash', tendered: 700, change_due: 80,
}

function Preview({ b, branch }) {
  const r = b.receipt
  return (
    <div className="receipt-print" style={{ maxWidth: r.paper === '58' ? 230 : 300 }}>
      <DocHeader branch={branch} branding={b} />
      <hr />
      <div>No: {SAMPLE.receipt_no}</div>
      <div>{new Date().toLocaleString()}</div>
      {r.showCashier && <div>Cashier: {SAMPLE.cashier}</div>}
      <hr />
      {SAMPLE.items.map((i) => (
        <div key={i.name} className="r-line"><div>{i.name}</div><div className="r-row"><span>{i.qty} {i.unit} × {i.unit_price.toFixed(2)}</span><span>{i.line_total.toFixed(2)}</span></div></div>
      ))}
      <hr />
      <div className="r-row r-total"><span>TOTAL</span><span>{SAMPLE.total.toFixed(2)}</span></div>
      <div className="r-row"><span>Paid (cash)</span><span>700.00</span></div>
      <div className="r-row"><span>Change</span><span>80.00</span></div>
      <hr />
      {r.footer && <div className="r-center" style={{ whiteSpace: 'pre-line' }}>{r.footer}</div>}
    </div>
  )
}

export default function Branding() {
  const { branch } = useAuth()
  const [b, setB] = useState(getBranding())
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get('branding').then((x) => setB({ ...DEFAULT_BRANDING, ...x, receipt: { ...DEFAULT_BRANDING.receipt, ...x.receipt }, background: { ...DEFAULT_BRANDING.background, ...x.background }, documents: { ...DEFAULT_BRANDING.documents, ...x.documents } })).catch(() => {}) }, [])
  // Live preview of colours/background while editing.
  useEffect(() => { applyBranding(b) }, [b])
  useEffect(() => () => { applyBranding(getBranding()) }, [])

  const up = (k) => (e) => setB({ ...b, [k]: e.target.value })
  const upR = (k) => (e) => setB({ ...b, receipt: { ...b.receipt, [k]: e.target.value } })
  const tick = (k, label) => <label key={k}><input type="checkbox" checked={!!b.receipt[k]} onChange={(e) => setB({ ...b, receipt: { ...b.receipt, [k]: e.target.checked } })} />{label}</label>
  async function pick(e, apply, max, type) {
    const f = e.target.files[0]; e.target.value = ''
    if (!f) return
    try { apply(await readImage(f, max, type)) } catch (x) { setMsg({ kind: 'bad', text: x.message }) }
  }
  async function save() {
    setBusy(true); setMsg(null)
    try { const r = await api.put('branding', b); saveBrandingLocal(r); setB(r); setMsg({ kind: 'ok', text: 'Saved. Your receipts, colours and logo are updated.' }) }
    catch (x) { setMsg({ kind: 'bad', text: x.message }) } finally { setBusy(false) }
  }
  const reset = () => { if (confirm('Reset everything on this page to the defaults? (You still need to press Save.)')) setB({ ...DEFAULT_BRANDING, name: b.name }) }

  return (
    <>
      <PageHead title="Branding & content" sub="Your logo, colours, background and the design of receipts and reports">
        <button className="btn" onClick={reset}>Reset</button>
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>
      </PageHead>
      {msg && <Banner kind={msg.kind === 'ok' ? 'ok' : 'bad'}>{msg.text}</Banner>}
      <div className="brand-grid">
        <div className="col" style={{ display: 'grid', gap: 16 }}>
          <section className="card pad">
            <h3>Business identity</h3>
            <div className="grid2">
              <Field label="Business name" hint="Shown in the menu and on receipts"><input value={b.name} onChange={up('name')} /></Field>
              <Field label="Tagline"><input value={b.tagline} onChange={up('tagline')} placeholder="e.g. Fresh spices since 1998" /></Field>
              <Field label="Address"><input value={b.address} onChange={up('address')} /></Field>
              <Field label="Phone"><input value={b.phone} onChange={up('phone')} /></Field>
              <Field label="Email"><input value={b.email} onChange={up('email')} /></Field>
              <Field label="Tax / registration number"><input value={b.taxId} onChange={up('taxId')} /></Field>
            </div>
            <Field label="Logo" hint="PNG with a transparent background works best. Printed in black & white on receipts.">
              <div className="row gap">
                {b.logo && <img src={b.logo} alt="" style={{ height: 56, maxWidth: 160, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 10, padding: 4, background: '#fff' }} />}
                <input type="file" accept="image/*" onChange={(e) => pick(e, (v) => setB({ ...b, logo: v }), 360)} />
                {b.logo && <button className="btn sm" onClick={() => setB({ ...b, logo: '' })}>Remove</button>}
              </div>
            </Field>
          </section>

          <section className="card pad">
            <h3>Look & feel</h3>
            <Field label="Brand colour" hint="Buttons, menu highlights and accents across the POS">
              <div className="row gap" style={{ flexWrap: 'wrap' }}>
                <div className="swatches">{SWATCHES.map((c) => <button key={c} type="button" aria-label={c} className={`swatch ${b.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setB({ ...b, color: c })} />)}</div>
                <input type="color" value={b.color} onChange={up('color')} style={{ padding: 2, width: 44, height: 36 }} />
              </div>
            </Field>
            <Field label="Page background">
              <div className="bg-modes">{BG_MODES.map(([k, l]) => <button type="button" key={k} className={`bg-mode ${b.background.mode === k ? 'on' : ''}`} onClick={() => setB({ ...b, background: { ...b.background, mode: k } })}>{l}</button>)}</div>
            </Field>
            {b.background.mode === 'color' && <Field label="Background colour"><input type="color" value={b.background.color} onChange={(e) => setB({ ...b, background: { ...b.background, color: e.target.value } })} style={{ padding: 2, width: 60, height: 36 }} /></Field>}
            {b.background.mode === 'image' && (
              <Field label="Background picture" hint="A soft white layer is placed over it so text stays readable.">
                <div className="row gap">
                  {b.background.image && <img src={b.background.image} alt="" style={{ height: 56, borderRadius: 10 }} />}
                  <input type="file" accept="image/*" onChange={(e) => pick(e, (v) => setB({ ...b, background: { ...b.background, image: v } }), 1400, 'image/jpeg')} />
                </div>
              </Field>
            )}
          </section>

          <section className="card pad">
            <h3>Receipt design</h3>
            <div className="grid2">
              <Field label="Paper width"><select value={b.receipt.paper} onChange={upR('paper')}><option value="80">80 mm (standard)</option><option value="58">58 mm (small)</option></select></Field>
            </div>
            <Field label="Show on the receipt"><div className="check-grid">
              {tick('showLogo', 'Logo')}{tick('showName', 'Business name')}{tick('showTagline', 'Tagline')}{tick('showBranch', 'Branch name')}
              {tick('showAddress', 'Address')}{tick('showPhone', 'Phone')}{tick('showEmail', 'Email')}{tick('showTaxId', 'Tax number')}{tick('showCashier', 'Cashier name')}
            </div></Field>
            <Field label="Header message" hint="Printed under the business details"><textarea rows={2} value={b.receipt.header} onChange={upR('header')} placeholder="e.g. Welcome! Prices include tax." /></Field>
            <Field label="Footer message" hint="Printed at the bottom of every receipt"><textarea rows={2} value={b.receipt.footer} onChange={upR('footer')} /></Field>
          </section>

          <section className="card pad">
            <h3>Reports & documents</h3>
            <Field label="Note printed on shift reports"><textarea rows={2} value={b.documents.note} onChange={(e) => setB({ ...b, documents: { note: e.target.value } })} placeholder="e.g. Confidential - for management use" /></Field>
            <small className="muted">The logo and business details above also appear at the top of shift reports.</small>
          </section>
        </div>

        <aside className="brand-preview">
          <h3 style={{ marginBottom: 10 }}>Receipt preview</h3>
          <Preview b={b} branch={branch} />
        </aside>
      </div>
    </>
  )
}
