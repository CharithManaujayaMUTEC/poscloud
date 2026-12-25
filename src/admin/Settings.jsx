import { useEffect, useState } from 'react'
import { useAdmin } from './AdminApp.jsx'
import { Head, Alert, Field, Check, Pill, setIn, getIn, fmtDT } from './ui.jsx'
import { fileToDataUrl } from '../shared/http.js'

const TABS = [['general', 'General & branding'], ['payments', 'Payments'], ['email', 'Email (SMTP)'], ['notifications', 'Notifications'], ['billing', 'Billing rules'], ['google', 'Google sign-in'], ['site', 'Website content']]
const ICONS = ['cart', 'boxes', 'clock', 'trend', 'wallet', 'shield', 'store', 'chart', 'users', 'barcode', 'receipt', 'leaf']
const EVENT_LABELS = {
  signup: ['New sign-up', 'Someone registers a business'], payment_received: ['Payment received', 'An invoice is paid'],
  bank_slip: ['Bank transfer submitted', 'A customer uploads a slip to review'], bank_rejected: ['Bank transfer rejected', 'You reject a transfer'],
  account_activated: ['Account activated', 'A workspace becomes ready (login details)'], expiring: ['Subscription ending soon', 'Reminder before the end date'],
  expired: ['Subscription expired', 'The end date has passed'], contact: ['Contact form message', 'A visitor writes to you'],
}
const VARS = '{{siteName}} {{ownerName}} {{businessName}} {{workspace}} {{planName}} {{cycle}} {{total}} {{invoiceNumber}} {{periodEnd}} {{daysLeft}} {{payUrl}} {{loginUrl}} {{adminUrl}} {{username}} {{reason}} {{name}} {{email}} {{message}}'

// Editable list of objects: fields = [[key, label, 'text'|'area'|'icon'], ...]
function ListEditor({ items, onChange, fields, blank, addLabel = '+ Add' }) {
  const set = (i, k, v) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)))
  return (
    <div>
      {items.map((it, i) => (
        <div className="a-list-item" key={i}>
          <div className="a-row2">{fields.map(([k, label, kind]) => (
            <Field key={k} label={label}>
              {kind === 'area' ? <textarea rows={2} value={it[k] || ''} onChange={(e) => set(i, k, e.target.value)} />
                : kind === 'icon' ? <select value={it[k] || ICONS[0]} onChange={(e) => set(i, k, e.target.value)}>{ICONS.map((x) => <option key={x}>{x}</option>)}</select>
                  : <input value={it[k] || ''} onChange={(e) => set(i, k, e.target.value)} />}
            </Field>))}</div>
          <button type="button" className="a-btn sm bad" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" className="a-btn sm" onClick={() => onChange([...items, { ...blank }])}>{addLabel}</button>
    </div>
  )
}

export default function Settings() {
  const { api } = useAdmin()
  const [all, setAll] = useState(null)
  const [tab, setTab] = useState('general')
  const [draft, setDraft] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notifyUrl, setNotifyUrl] = useState('')
  const [testTo, setTestTo] = useState('')
  const [log, setLog] = useState(null)

  useEffect(() => { api.get('admin/settings').then((r) => { setAll(r.settings); setNotifyUrl(r.notifyUrl); setDraft(r.settings.general) }).catch((e) => setMsg({ kind: 'bad', text: e.message })) }, [])
  const pick = (t) => { setTab(t); setDraft(all[t]); setMsg(null); setLog(null) }
  const set = (path, v) => setDraft((d) => setIn(d, path, v))
  const g = (path) => getIn(draft, path)
  const bind = (path) => ({ value: g(path) ?? '', onChange: (e) => set(path, e.target.value) })
  const num = (path) => ({ type: 'number', value: g(path) ?? '', onChange: (e) => set(path, e.target.value === '' ? '' : Number(e.target.value)) })

  async function save(e) {
    e?.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const r = await api.put(`admin/settings/${tab}`, draft)
      setAll({ ...all, [tab]: r.settings }); setDraft(r.settings); setMsg({ kind: 'ok', text: 'Saved. Changes are live immediately.' })
    } catch (x) { setMsg({ kind: 'bad', text: x.message }) } finally { setBusy(false) }
  }
  async function pickFile(e, path, side) {
    const file = e.target.files[0]
    if (!file) return
    try { set(path, await fileToDataUrl(file, side, 0.9, true)) } catch (x) { setMsg({ kind: 'bad', text: x.message }) }
  }

  if (!draft) return <p className="muted">{msg ? <Alert kind="bad">{msg.text}</Alert> : 'Loading…'}</p>
  return (
    <>
      <Head title="Settings" sub="Everything is configured here - no environment variables needed." />
      <div className="a-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>)}</div>
      <Alert kind={msg?.kind}>{msg?.text}</Alert>
      <form className="a-card" onSubmit={save}>
        {tab === 'general' && <>
          <h2>General & branding</h2>
          <div className="a-row2"><Field label="Product / site name"><input required {...bind('siteName')} /></Field><Field label="Tagline"><input {...bind('tagline')} /></Field></div>
          <div className="a-row3">
            <Field label="Brand colour"><input type="color" {...bind('primaryColor')} style={{ height: 42, padding: 4 }} /></Field>
            <Field label="Dark colour (hero, nav, footer)"><input type="color" {...bind('darkColor')} style={{ height: 42, padding: 4 }} /></Field>
            <Field label="Logo (optional)" hint="Replaces the text logo. PNG/SVG/JPG, small.">
              <input type="file" accept="image/*" onChange={(e) => pickFile(e, 'logo', 520)} />{g('logo') && <span className="gap"><img src={g('logo')} alt="" height={34} /><button type="button" className="a-btn sm" onClick={() => set('logo', '')}>Remove</button></span>}</Field>
          </div>
          <div className="a-row3"><Field label="Support email"><input type="email" {...bind('supportEmail')} /></Field><Field label="Support phone"><input {...bind('supportPhone')} /></Field><Field label="WhatsApp"><input {...bind('whatsapp')} /></Field></div>
          <Field label="Address"><input {...bind('address')} /></Field>
          <div className="a-row3"><Field label="Currency code" hint="e.g. LKR, USD (PayHere supports LKR & USD)"><input {...bind('currency')} /></Field><Field label="Currency symbol"><input {...bind('currencySymbol')} /></Field>
            <Field label="Public website URL" hint="Used in emails & payment callbacks, e.g. https://pos.example.com. Leave empty to detect automatically."><input {...bind('publicUrl')} placeholder="https://" /></Field></div>
          <Field label="Meta (Facebook/Instagram) Pixel ID" hint="Numbers only, from Meta Events Manager. Tracks visits, sign-ups and purchases for your ads. Leave empty to turn tracking off."><input {...bind('metaPixelId')} inputMode="numeric" placeholder="e.g. 1234567890123456" /></Field>
          <Check checked={g('signupOpen')} onChange={(v) => set('signupOpen', v)}>Allow new businesses to sign up</Check>
          <Field label="Purchase notice (shown before signup and payment, one point per line)"><textarea rows={4} {...bind('purchaseNotice')} /></Field>
          <Field label="Terms of service text (optional)"><textarea rows={4} {...bind('termsText')} /></Field>
          <Field label="Privacy policy text (optional)"><textarea rows={4} {...bind('privacyText')} /></Field>
        </>}

        {tab === 'payments' && <>
          <h2>Card payments - PayHere</h2>
          <Check checked={g('payhere.enabled')} onChange={(v) => set('payhere.enabled', v)}>Enable online card payment</Check>
          <div className="a-row3">
            <Field label="Merchant ID"><input {...bind('payhere.merchantId')} /></Field>
            <Field label="Merchant secret" hint="Stored in the database; shown masked."><input type="password" {...bind('payhere.merchantSecret')} autoComplete="new-password" /></Field>
            <div><Check checked={g('payhere.sandbox')} onChange={(v) => set('payhere.sandbox', v)}>Sandbox (test) mode</Check><small className="muted">Turn OFF to take real payments.</small></div>
          </div>
          <Alert kind="info">In your PayHere account add this domain and set the Notify URL to <b>{notifyUrl}</b> (it must be public HTTPS - localhost cannot receive it). Payments are only confirmed from PayHere's signed server notification.</Alert>
          <h2 className="mt">Bank transfer</h2>
          <Check checked={g('bank.enabled')} onChange={(v) => set('bank.enabled', v)}>Enable bank transfer (you approve each payment)</Check>
          <div className="a-row2"><Field label="Bank"><input {...bind('bank.bankName')} /></Field><Field label="Account name"><input {...bind('bank.accountName')} /></Field></div>
          <div className="a-row2"><Field label="Account number"><input {...bind('bank.accountNumber')} /></Field><Field label="Branch"><input {...bind('bank.branch')} /></Field></div>
          <Field label="Instructions shown to the customer"><textarea rows={3} {...bind('bank.instructions')} /></Field>
        </>}

        {tab === 'google' && <>
          <h2>Sign in with Google</h2>
          <Check checked={g('enabled')} onChange={(v) => set('enabled', v)}>Enable Google sign-in (admin login, business owner login, sign-up form)</Check>
          <Field label="Google OAuth client ID" hint="Looks like 1234-abc.apps.googleusercontent.com. It is public, so it is not masked."><input {...bind('clientId')} placeholder="xxxxxxxx.apps.googleusercontent.com" /></Field>
          <Alert kind="info">In Google Cloud Console → APIs & Services → Credentials → Create credentials → OAuth client ID → <b>Web application</b>. Add <b>{window.location.origin}</b> under "Authorized JavaScript origins" (add your custom domain too). No redirect URI or client secret is needed. Admins match by their admin email; business owners match by the email they registered with.</Alert>
        </>}

        {tab === 'email' && <>
          <h2>Email (SMTP)</h2>
          <Check checked={g('enabled')} onChange={(v) => set('enabled', v)}>Send emails</Check>
          <div className="a-row3"><Field label="SMTP host"><input {...bind('host')} placeholder="smtp.gmail.com" /></Field><Field label="Port"><input {...num('port')} /></Field><div style={{ paddingTop: 22 }}><Check checked={g('secure')} onChange={(v) => set('secure', v)}>Use SSL/TLS (port 465)</Check></div></div>
          <div className="a-row2"><Field label="Username"><input {...bind('user')} autoComplete="off" /></Field><Field label="Password" hint="Stored in the database; shown masked."><input type="password" {...bind('pass')} autoComplete="new-password" /></Field></div>
          <div className="a-row2"><Field label="From name"><input {...bind('fromName')} /></Field><Field label="From email"><input type="email" {...bind('fromEmail')} /></Field></div>
          <div className="a-card" style={{ background: '#faf9ff', marginBottom: 0 }}>
            <h3>Send a test email</h3><p className="muted sm">Save the settings first, then test.</p>
            <div className="gap"><input style={{ maxWidth: 280 }} type="email" placeholder="you@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
              <button type="button" className="a-btn" onClick={async () => { try { await api.post('admin/settings-email-test', { to: testTo }); setMsg({ kind: 'ok', text: 'Test email sent.' }) } catch (x) { setMsg({ kind: 'bad', text: x.message }) } }}>Send test</button>
              <button type="button" className="a-btn" onClick={async () => setLog(await api.get('admin/email-log'))}>Show recent emails</button></div>
            {log && <div className="a-scroll mt"><table className="a-tbl"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Result</th></tr></thead><tbody>{log.map((l) => <tr key={l.id}><td className="sm">{fmtDT(l.created_at)}</td><td>{l.to_email}</td><td>{l.subject}</td><td><Pill s={l.status} />{l.error && <span className="sm muted"> {l.error}</span>}</td></tr>)}</tbody></table></div>}
          </div>
        </>}

        {tab === 'notifications' && <>
          <h2>Notifications</h2>
          <div className="a-row2">
            <Field label="Admin email addresses" hint="Comma separated. Empty = the support email."><input {...bind('adminEmails')} /></Field>
            <Field label="Renewal reminders (days before the end date)" hint="e.g. 7,3,1"><input {...bind('reminderDays')} /></Field>
          </div>
          <p className="muted sm">Placeholders you can use: {VARS}</p>
          {Object.entries(EVENT_LABELS).map(([ev, [title, sub]]) => (
            <div className="a-list-item" key={ev}>
              <div className="gap" style={{ justifyContent: 'space-between' }}><div><b>{title}</b> <span className="muted sm">- {sub}</span></div>
                <div className="gap"><Check checked={g(`events.${ev}.bell`)} onChange={(v) => set(`events.${ev}.bell`, v)}>Dashboard bell</Check><Check checked={g(`events.${ev}.admin`)} onChange={(v) => set(`events.${ev}.admin`, v)}>Email admins</Check><Check checked={g(`events.${ev}.customer`)} onChange={(v) => set(`events.${ev}.customer`, v)}>Email customer</Check></div></div>
              <Field label="Subject"><input {...bind(`events.${ev}.subject`)} /></Field>
              <Field label="Message"><textarea rows={5} {...bind(`events.${ev}.body`)} /></Field>
            </div>
          ))}
        </>}

        {tab === 'billing' && <>
          <h2>Billing rules</h2>
          <div className="a-row3"><Field label="Tax / VAT %" hint="Added on top of plan prices. 0 = none."><input {...num('taxPercent')} step="0.01" /></Field><Field label="Tax label"><input {...bind('taxLabel')} /></Field><Field label="Invoice number prefix"><input {...bind('invoicePrefix')} /></Field></div>
          <Field label="Grace period (days)" hint="After a subscription ends the shop can keep selling for this long (with a warning), then it is locked until renewed."><input {...num('graceDays')} /></Field>
          <h3>Sale / discount</h3>
          <Check checked={g('promo.enabled')} onChange={(v) => set('promo.enabled', v)}>Run a sale: take a percentage off new purchases of every paid plan</Check>
          <div className="a-row3"><Field label="Discount %"><input {...num('promo.percent')} step="1" /></Field><Field label="Sale name (shown on the site)"><input {...bind('promo.label')} placeholder="Christmas offer" /></Field>
            <Field label="Last day of the sale" hint="Sri Lanka time. Empty = no end date."><input type="date" {...bind('promo.endsAt')} /></Field></div>
          <Check checked={g('allowTrialWithoutPayment')} onChange={(v) => set('allowTrialWithoutPayment', v)}>Start free trials immediately without payment (for plans that have trial days)</Check>
        </>}

        {tab === 'site' && <>
          <h2>Website content</h2>
          <h3>Hero</h3>
          <div className="a-row2"><Field label="Badge"><input {...bind('hero.badge')} /></Field><Field label="Highlighted phrase (inside the title)"><input {...bind('hero.highlight')} /></Field></div>
          <Field label="Title"><input {...bind('hero.title')} /></Field><Field label="Subtitle"><textarea rows={2} {...bind('hero.subtitle')} /></Field>
          <div className="a-row2"><Field label="Primary button"><input {...bind('hero.primaryCta')} /></Field><Field label="Secondary button"><input {...bind('hero.secondaryCta')} /></Field></div>
          <Field label="Hero bullet points (one per line)"><textarea rows={3} value={(g('hero.points') || []).join('\n')} onChange={(e) => set('hero.points', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} /></Field>
          <Field label="Hero picture (optional - leave empty to use the built-in shop illustration)">
            <div className="gap">{g('hero.image') && <img src={g('hero.image')} alt="" style={{ height: 60, borderRadius: 8 }} />}
              <input type="file" accept="image/*" onChange={(e) => pickFile(e, 'hero.image', 900)} />
              {g('hero.image') && <button type="button" className="a-btn sm bad" onClick={() => set('hero.image', '')}>Remove</button>}</div>
          </Field>
          <h3 className="mt">“No developer needed” section</h3>
          <div className="a-row2"><Field label="Eyebrow"><input {...bind('nodev.eyebrow')} /></Field><Field label="Highlighted phrase"><input {...bind('nodev.highlight')} /></Field></div>
          <Field label="Title"><input {...bind('nodev.title')} /></Field><Field label="Text"><textarea rows={2} {...bind('nodev.text')} /></Field>
          <ListEditor items={g('nodev.items') || []} onChange={(v) => set('nodev.items', v)} fields={[['icon', 'Icon', 'icon'], ['title', 'Title'], ['text', 'Text', 'area']]} blank={{ icon: 'cart', title: '', text: '' }} addLabel="+ Add card" />
          <h3 className="mt">Company (“Built by”) section</h3>
          <Check checked={g('company.enabled')} onChange={(v) => set('company.enabled', v)}>Show the company section and footer credit</Check>
          <div className="a-row3"><Field label="Company name"><input {...bind('company.name')} /></Field><Field label="Website"><input {...bind('company.url')} /></Field><Field label="Email"><input {...bind('company.email')} /></Field></div>
          <div className="a-row3"><Field label="Eyebrow"><input {...bind('company.eyebrow')} /></Field><Field label="Title"><input {...bind('company.title')} /></Field><Field label="Highlighted phrase"><input {...bind('company.highlight')} /></Field></div>
          <Field label="Text"><textarea rows={3} {...bind('company.text')} /></Field>
          <Field label="Button label"><input {...bind('company.button')} /></Field>
          <Field label="Services (one per line)"><textarea rows={4} value={(g('company.services') || []).join('\n')} onChange={(e) => set('company.services', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} /></Field>
          <h3 className="mt">“Trusted by” strip</h3>
          <div className="a-row2"><Field label="Label"><input {...bind('trust.label')} /></Field><Field label="Names (comma separated)"><input value={(g('trust.names') || []).join(', ')} onChange={(e) => set('trust.names', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} /></Field></div>
          <h3 className="mt">Stats section</h3>
          <div className="a-row2"><Field label="Title"><input {...bind('stats.title')} /></Field><Field label="Highlighted phrase"><input {...bind('stats.highlight')} /></Field></div>
          <Field label="Text"><textarea rows={2} {...bind('stats.text')} /></Field><Field label="Button"><input {...bind('stats.button')} /></Field>
          <ListEditor items={g('stats.items') || []} onChange={(v) => set('stats.items', v)} fields={[['value', 'Value'], ['label', 'Label']]} blank={{ value: '', label: '' }} addLabel="+ Add stat (max 4 shown)" />
          <h3 className="mt">Pricing section</h3>
          <div className="a-row2"><Field label="Title"><input {...bind('pricing.title')} /></Field><Field label="Text"><input {...bind('pricing.text')} /></Field></div>
          <p className="muted sm">Plans themselves are edited under “Plans & pricing”.</p>
          <h3 className="mt">Features</h3>
          <div className="a-row3"><Field label="Eyebrow"><input {...bind('features.eyebrow')} /></Field><Field label="Title"><input {...bind('features.title')} /></Field><Field label="Text"><input {...bind('features.text')} /></Field></div>
          <ListEditor items={g('features.items') || []} onChange={(v) => set('features.items', v)} fields={[['icon', 'Icon', 'icon'], ['title', 'Title'], ['text', 'Text', 'area']]} blank={{ icon: 'cart', title: '', text: '' }} addLabel="+ Add feature" />
          <h3 className="mt">How it works</h3>
          <Field label="Title"><input {...bind('steps.title')} /></Field>
          <ListEditor items={g('steps.items') || []} onChange={(v) => set('steps.items', v)} fields={[['title', 'Title'], ['text', 'Text']]} blank={{ title: '', text: '' }} addLabel="+ Add step" />
          <h3 className="mt">Testimonials</h3>
          <ListEditor items={g('testimonials') || []} onChange={(v) => set('testimonials', v)} fields={[['name', 'Name'], ['role', 'Role'], ['text', 'Quote', 'area']]} blank={{ name: '', role: '', text: '' }} addLabel="+ Add testimonial" />
          <h3 className="mt">FAQ</h3>
          <ListEditor items={g('faq') || []} onChange={(v) => set('faq', v)} fields={[['q', 'Question'], ['a', 'Answer', 'area']]} blank={{ q: '', a: '' }} addLabel="+ Add question" />
          <h3 className="mt">Call to action, footer & SEO</h3>
          <div className="a-row3"><Field label="CTA title"><input {...bind('cta.title')} /></Field><Field label="CTA text"><input {...bind('cta.text')} /></Field><Field label="CTA button"><input {...bind('cta.button')} /></Field></div>
          <Field label="Footer text"><input {...bind('footer.text')} /></Field>
          <div className="a-row2"><Field label="SEO title"><input {...bind('seo.title')} /></Field><Field label="SEO description"><input {...bind('seo.description')} /></Field></div>
        </>}

        <div className="mt"><button className="a-btn pri" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </>
  )
}
