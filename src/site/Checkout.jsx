import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { publicApi, money, fileToDataUrl } from '../shared/http.js'
import { Logo, Notice } from './Landing.jsx'
import { Link } from 'react-router-dom'
import { trackOnce, track, flag, flagged } from './track.js'

export default function Checkout() {
  const { token } = useParams()
  const [sp] = useSearchParams()
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [bank, setBank] = useState(false)
  const [ok, setOk] = useState(false)
  const [note, setNote] = useState('')
  const [slip, setSlip] = useState(null)
  const [slipName, setSlipName] = useState('')
  const [polls, setPolls] = useState(0)
  const formRef = useRef(null)
  const [ph, setPh] = useState(null)

  const load = () => publicApi.get(`site/invoice/${token}`).then(setD).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [token])

  // Back from PayHere: the signed server notification marks the invoice paid, so wait for it for a minute.
  const waiting = sp.get('returned') && d && d.invoice.status !== 'paid' && polls < 20
  useEffect(() => {
    if (!waiting) return
    const t = setTimeout(() => { setPolls((n) => n + 1); load() }, 3000)
    return () => clearTimeout(t)
  }, [waiting, polls])

  useEffect(() => { if (ph && formRef.current) formRef.current.submit() }, [ph])

  // Ad tracking: checkout opened, and a purchase only when this browser really started a payment (or came back from PayHere).
  useEffect(() => {
    if (!d) return
    const i = d.invoice, val = { value: Number(i.total) || 0, currency: i.currency || 'LKR', content_name: i.plan_name }
    if (i.status === 'paid') {
      if (sp.get('returned') || flagged('pay_' + token)) trackOnce('purchase_' + token, 'Purchase', val)
    } else if (i.status !== 'awaiting_review') trackOnce('checkout_' + token, 'InitiateCheckout', val)
  }, [d, token])

  if (err && !d) return <div className="formpage"><div className="wrap"><div className="fgrid one"><div className="fcard"><div className="alert bad">{err}</div></div></div></div></div>
  if (!d) return <div className="wrap" style={{ padding: 60 }}>Loading…</div>
  const { invoice: i, methods } = d
  const sym = d.general.currencySymbol || i.currency
  const paid = i.status === 'paid'

  async function payHere() {
    setErr(''); setBusy(true)
    try { flag('pay_' + token, '1'); track('AddPaymentInfo', { value: Number(i.total) || 0, currency: i.currency || 'LKR' }); setPh(await publicApi.post(`site/invoice/${token}/payhere`)) } catch (e) { setErr(e.message); setBusy(false) }
  }
  async function pickSlip(e) {
    const file = e.target.files[0]
    if (!file) return
    try { setSlip(await fileToDataUrl(file, 1400, 0.8)); setSlipName(file.name) } catch (x) { setErr(x.message) }
  }
  async function sendBank(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await publicApi.post(`site/invoice/${token}/bank`, { note, slip }); track('AddPaymentInfo', { value: Number(i.total) || 0, currency: i.currency || 'LKR', content_name: 'bank transfer' }); await load(); setBank(false) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  return (
    <div className="formpage"><div className="wrap">
      <Logo />
      <div className="fgrid">
        <div className="fcard">
          {paid ? (
            <div className="status-big">
              <div className="ico">✓</div><h2>Payment received</h2>
              <p style={{ color: 'var(--muted)' }}>Thank you! {i.business} is active{i.period_end ? ` until ${new Date(i.period_end).toLocaleDateString()}` : ''}.</p>
              <div className="bank" style={{ textAlign: 'left' }}><div><span>Workspace code</span><b>{i.workspace}</b></div><div><span>Username</span><b>owner</b></div></div>
              <a className="sbtn primary lg block" href="/app/">Open the POS</a>
            </div>
          ) : i.status === 'awaiting_review' ? (
            <div className="status-big"><div className="ico" style={{ background: '#fff4de', color: '#86560a' }}>⏳</div><h2>Waiting for confirmation</h2>
              <p style={{ color: 'var(--muted)' }}>We received your bank transfer details for invoice {i.number}. Your account is activated as soon as we confirm the payment (usually within one business day){d.general.supportEmail ? <> - questions? <a href={`mailto:${d.general.supportEmail}`}>{d.general.supportEmail}</a></> : ''}.</p></div>
          ) : (
            <>
              <h2>Complete your payment</h2>
              {sp.get('cancelled') && <div className="alert warn">The online payment was cancelled. You can try again.</div>}
              {sp.get('returned') && <div className="alert info">Confirming your payment… this can take a few seconds.</div>}
              {i.status === 'failed' && <div className="alert bad">The last payment attempt failed. Please try again.</div>}
              {i.reject_reason && <div className="alert bad">Your previous bank transfer was not confirmed: {i.reject_reason}</div>}
              {err && <div className="alert bad">{err}</div>}
              {!bank ? (
                <>
                <Notice text={d.general.purchaseNotice} />
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '0 0 14px', fontSize: 13 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>I have read and accept the {d.general.termsText ? <Link to="/terms" target="_blank">terms</Link> : 'terms'} and understand the notice above.</span></label>
                <div className="paym" style={ok ? undefined : { opacity: .5, pointerEvents: 'none' }}>
                  {methods.payhere && <button disabled={busy} onClick={payHere}><span style={{ fontSize: 24 }}>💳</span><span>Pay by card<small>Secure online payment via PayHere</small></span></button>}
                  {methods.bank && <button onClick={() => setBank(true)}><span style={{ fontSize: 24 }}>🏦</span><span>Bank transfer<small>Transfer and upload the slip - activated after we confirm</small></span></button>}
                  {!methods.payhere && !methods.bank && <div className="alert warn">No payment method is available right now. Please contact {d.general.supportEmail || 'support'}.</div>}
                </div>
                </>
              ) : (
                <form onSubmit={sendBank}>
                  <div className="bank">
                    {methods.bank.bankName && <div><span>Bank</span><b>{methods.bank.bankName}</b></div>}
                    {methods.bank.accountName && <div><span>Account name</span><b>{methods.bank.accountName}</b></div>}
                    {methods.bank.accountNumber && <div><span>Account number</span><b>{methods.bank.accountNumber}</b></div>}
                    {methods.bank.branch && <div><span>Branch</span><b>{methods.bank.branch}</b></div>}
                    <div><span>Amount</span><b>{money(sym, i.total)}</b></div><div><span>Reference</span><b>{i.number}</b></div>
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--muted)' }}>{methods.bank.instructions}</p>
                  <label className="fld"><span>Payment slip (photo or PDF)</span><input type="file" accept="image/*,application/pdf" onChange={pickSlip} />{slipName && <small>✓ {slipName}</small>}</label>
                  <label className="fld"><span>Note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Transfer date, reference…" /></label>
                  <div className="two"><button type="button" className="sbtn" onClick={() => setBank(false)}>Back</button><button className="sbtn primary" disabled={busy}>{busy ? 'Sending…' : 'I have paid'}</button></div>
                </form>
              )}
              {ph && (
                <form ref={formRef} method="POST" action={ph.action} style={{ display: 'none' }}>
                  {Object.entries(ph.fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} readOnly />)}
                </form>
              )}
            </>
          )}
        </div>
        <div className="fcard">
          <h3 style={{ marginBottom: 14 }}>Invoice {i.number}</h3>
          <div className="sum">
            <div><span>Business</span><b>{i.business}</b></div>
            <div><span>{i.description}</span><span>{money(sym, i.amount)}</span></div>
            {Number(i.tax) > 0 && <div><span>Tax</span><span>{money(sym, i.tax)}</span></div>}
            <div className="t"><span>Total</span><span>{money(sym, i.total)}</span></div>
          </div>
        </div>
      </div>
    </div></div>
  )
}
