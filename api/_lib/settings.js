import { randomBytes } from 'node:crypto'
import { rawQuery, ensurePlatformSchema } from './db.js'

// Everything that used to live in environment variables (payment keys, SMTP, templates, branding...)
// is stored in the app_settings table and edited from the admin dashboard. Only DATABASE_URL stays an env var.
export const MASK = '••••••••'
export const SECRET_PATHS = { payments: ['payhere.merchantSecret'], email: ['pass'], security: ['jwtSecret'] }

const T = {
  signup: {
    admin: true, bell: true, customer: true,
    subject: 'Welcome to {{siteName}} - complete your subscription',
    body: 'Hi {{ownerName}},\n\nThanks for registering {{businessName}} on {{siteName}}.\nYour workspace code is "{{workspace}}".\n\nPlan: {{planName}} ({{cycle}})\nAmount due: {{total}}\n\nComplete your payment here to activate your account:\n{{payUrl}}\n\nIf you need help, reply to this email.\n\n{{siteName}}',
  },
  payment_received: {
    admin: true, bell: true, customer: true,
    subject: 'Payment received - {{invoiceNumber}}',
    body: 'Hi {{ownerName}},\n\nWe received your payment of {{total}} for {{planName}} ({{cycle}}).\nInvoice: {{invoiceNumber}}\nYour subscription is active until {{periodEnd}}.\n\nSign in: {{loginUrl}}\n\nThank you,\n{{siteName}}',
  },
  bank_slip: {
    admin: true, bell: true, customer: false,
    subject: 'Bank transfer to review - {{businessName}}',
    body: '{{businessName}} says they paid {{total}} by bank transfer for invoice {{invoiceNumber}}.\nReview it in the admin dashboard: {{adminUrl}}',
  },
  bank_rejected: {
    admin: false, bell: false, customer: true,
    subject: 'Your bank transfer could not be confirmed - {{invoiceNumber}}',
    body: 'Hi {{ownerName}},\n\nWe could not confirm your bank transfer for invoice {{invoiceNumber}}.\nReason: {{reason}}\n\nYou can try again here: {{payUrl}}\n\n{{siteName}}',
  },
  account_activated: {
    admin: false, bell: false, customer: true,
    subject: 'Your {{siteName}} account is ready',
    body: 'Hi {{ownerName}},\n\nYour POS workspace is ready.\n\nSign in at: {{loginUrl}}\nWorkspace code: {{workspace}}\nUsername: {{username}}\nPassword: the one you chose when registering\n\nWelcome aboard,\n{{siteName}}',
  },
  expiring: {
    admin: false, bell: false, customer: true,
    subject: 'Your {{siteName}} subscription ends in {{daysLeft}} day(s)',
    body: 'Hi {{ownerName}},\n\nYour {{planName}} subscription for {{businessName}} ends on {{periodEnd}} ({{daysLeft}} day(s) left).\nRenew now to avoid any interruption: {{loginUrl}}\n\n{{siteName}}',
  },
  expired: {
    admin: true, bell: true, customer: true,
    subject: 'Your {{siteName}} subscription has expired',
    body: 'Hi {{ownerName}},\n\nThe subscription for {{businessName}} has expired. Sign in and renew to keep using the POS: {{loginUrl}}\n\n{{siteName}}',
  },
  contact: {
    admin: true, bell: true, customer: false,
    subject: 'New message from {{name}}',
    body: 'From: {{name}} <{{email}}> {{phone}}\n\n{{message}}',
  },
}

export const DEFAULTS = {
  general: {
    siteName: 'PosCloud', tagline: 'Simplify Work. Scale Your Shop.',
    primaryColor: '#6d3ff2', darkColor: '#0f0e24', logo: '',
    supportEmail: '', supportPhone: '', address: '', whatsapp: '',
    currency: 'LKR', currencySymbol: 'Rs', timezone: 'Asia/Colombo',
    signupOpen: true, publicUrl: '', termsText: '', privacyText: '',
  },
  billing: {
    taxPercent: 0, taxLabel: 'Tax', graceDays: 3, invoicePrefix: 'INV-',
    allowTrialWithoutPayment: true, yearlyMonthsFree: 2,
  },
  payments: {
    payhere: { enabled: false, sandbox: true, merchantId: '', merchantSecret: '' },
    bank: { enabled: true, bankName: '', accountName: '', accountNumber: '', branch: '', instructions: 'Transfer the invoice total and upload the slip. We activate your account within one business day.' },
  },
  email: { enabled: false, host: '', port: 587, secure: false, user: '', pass: '', fromName: '', fromEmail: '' },
  notifications: { adminEmails: '', reminderDays: '7,3,1', events: T },
  google: { enabled: false, clientId: '' },
  security: { jwtSecret: '' },
  site: {
    hero: {
      badge: 'Point of sale for modern shops',
      title: 'Run your shop from one smart POS.', highlight: 'smart POS',
      subtitle: 'Sell by weight or piece, track stock and expiry, manage cashier shifts and see your profit - across every branch, even when the internet drops.',
      primaryCta: 'Start free trial', secondaryCta: 'See pricing',
      points: ['No developer or IT team needed', 'Pick a plan, add your shop details, and you are online', 'Keeps selling offline and syncs when the internet is back'],
      image: '',
    },
    nodev: {
      eyebrow: 'No software developer needed', title: 'Your own POS, live in minutes', highlight: 'live in minutes',
      text: 'You do not need to hire anyone, install servers or buy special software. Subscribe, enter your shop details and start billing from any phone, tablet or computer.',
      items: [
        { icon: 'store', title: 'Buy a plan', text: 'Choose the plan that fits your shop and pay online or by bank transfer.' },
        { icon: 'users', title: 'Add your details', text: 'Enter your business name, products and staff. Your private workspace is created for you.' },
        { icon: 'cart', title: 'You are online', text: 'Sign in from any device and start selling straight away. Nothing to install or maintain.' },
        { icon: 'leaf', title: 'Works offline too', text: 'Lost the internet or power? Keep billing; everything syncs automatically when you reconnect.' },
      ],
    },
    trust: { label: 'Trusted by', names: [] },
    stats: { title: '', highlight: '', text: '', button: 'See how it works', items: [] },
    pricing: { title: 'Simple, Transparent Pricing', text: 'Pick a plan, pay online, and start selling in minutes. Cancel any time.' },
    features: {
      eyebrow: 'Everything included', title: 'Everything you need to run your shop', text: 'Powerful tools that work offline, scale with your branches and keep your team accountable.',
      items: [
        { icon: 'cart', title: 'Fast offline POS', text: 'Weigh or count, scan barcodes, hold orders and keep selling when the network drops. Everything syncs later.' },
        { icon: 'boxes', title: 'Stock, batches & expiry', text: 'Receive stock in batches, sell the earliest-expiring first and get alerts before goods expire.' },
        { icon: 'clock', title: 'Shifts & cash drawer', text: 'Open, pause and close cashier shifts, record cash in/out and reconcile the drawer with an end-of-shift report.' },
        { icon: 'trend', title: 'Sales & profit analytics', text: 'Daily and monthly sales, best sellers, busiest hours, cashier and branch comparisons and true profit.' },
        { icon: 'wallet', title: 'Expenses & recurring costs', text: 'Track rent, salaries and bills - recurring monthly costs post themselves so profit is always right.' },
        { icon: 'shield', title: 'Roles & activity log', text: 'Give every user exactly the access they need and see who did what, and when.' },
        { icon: 'receipt', title: 'Your own branding', text: 'Add your logo, brand colour and page background, and design your receipts and shift reports with your own header, footer and paper size.' },
        { icon: 'store', title: 'Multiple branches', text: 'Run several shops from one account, switch branches in a tap and compare their sales and stock side by side.' },
        { icon: 'barcode', title: 'Barcodes & labels', text: 'Scan to sell, print product barcode labels and keep your catalogue tidy with categories, prices and units.' },
      ],
    },
    steps: {
      title: 'Up and running in minutes',
      items: [
        { title: 'Choose a plan', text: 'Compare plans and pick the one that fits your shop. Start with a free trial where available.' },
        { title: 'Create your workspace', text: 'Tell us your business name, choose a workspace code and a password.' },
        { title: 'Pay securely', text: 'Pay online by card or by bank transfer. Your account is activated automatically.' },
        { title: 'Start selling', text: 'Add products, invite your cashiers and ring up your first sale.' },
      ],
    },
    testimonials: [],
    faq: [
      { q: 'Does it work without internet?', a: 'Yes. Sales and stock changes are saved on the device and upload automatically when the connection returns.' },
      { q: 'Can I manage several branches?', a: 'Yes. Plans include one or more branches; each user can be restricted to a single branch.' },
      { q: 'How do I pay?', a: 'By card online or by bank transfer, depending on what is enabled. Bank transfers are activated once we confirm the slip.' },
      { q: 'What happens when my subscription ends?', a: 'You get a few days of grace. After that the POS is locked until you renew - your data is kept safe.' },
      { q: 'Can I change plans later?', a: 'Yes. Upgrade or switch between monthly and yearly billing from the Billing page inside the POS.' },
    ],
    cta: { title: 'Ready to simplify your shop?', text: 'Create your workspace and start selling today.', button: 'Get started' },
    company: {
      enabled: true, name: 'CigmaLabs', url: 'https://www.cigmalabs.com/', email: 'cygmalabs@gmail.com',
      eyebrow: 'Built by CigmaLabs', title: 'A product of CigmaLabs', highlight: 'CigmaLabs',
      text: 'CigmaLabs is a digital agency that designs and builds e-commerce platforms, web apps and business software for clients worldwide. PosCloud comes from the same team, so you talk directly to the people who build it.',
      services: ['Product & Software Engineering', 'Websites & Web Apps', 'Mobile Solutions', 'Cloud & DevOps', 'AI, Data & Analytics', '24/7 Support Services'],
      button: 'Visit CigmaLabs',
    },
    footer: { text: 'Point of sale software for shops that sell by weight and by piece.' },
    seo: { title: 'PosCloud - Cloud POS for shops', description: 'Offline-ready point of sale with stock, expiry, shifts, analytics and finance. Subscribe online and start selling today.' },
  },
}

export const DEFAULT_PLANS = [
  {
    slug: 'starter', name: 'Starter', tagline: 'For a single small shop', price_monthly: 0, price_yearly: 0, trial_days: 0,
    max_branches: 1, max_users: 3, max_products: 100, popular: 0, sort_order: 1,
    features: { finance: false, sales_analytics: false, shifts: true, activity_log: false, custom_roles: false },
    highlights: ['1 branch', 'Up to 3 users', '100 products', 'Offline POS & receipts', 'Email support'],
  },
  {
    slug: 'pro', name: 'Pro', tagline: 'For growing shops', price_monthly: 4900, price_yearly: 49000, trial_days: 14,
    max_branches: 3, max_users: 15, max_products: null, popular: 1, sort_order: 2,
    features: { finance: true, sales_analytics: true, shifts: true, activity_log: true, custom_roles: true },
    highlights: ['Up to 3 branches', 'Up to 15 users', 'Unlimited products', 'Sales & finance analytics', 'Shifts & cash drawer', 'Priority support'],
  },
  {
    slug: 'business', name: 'Business', tagline: 'For chains and busy shops', price_monthly: 12900, price_yearly: 129000, trial_days: 14,
    max_branches: null, max_users: null, max_products: null, popular: 0, sort_order: 3,
    features: { finance: true, sales_analytics: true, shifts: true, activity_log: true, custom_roles: true },
    highlights: ['Unlimited branches', 'Unlimited users', 'Unlimited products', 'Everything in Pro', 'Dedicated account manager'],
  },
]

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
export function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over
  const out = { ...base }
  for (const k of Object.keys(over)) out[k] = isObj(base[k]) ? merge(base[k], over[k]) : over[k]
  return out
}

let cache = null, cacheAt = 0
export function invalidateSettings() { cache = null }

async function load() {
  if (cache && Date.now() - cacheAt < 10000) return cache
  await ensurePlatformSchema()
  const { rows } = await rawQuery('SELECT k, v FROM app_settings')
  const stored = {}
  for (const r of rows) { try { stored[r.k] = JSON.parse(r.v) } catch { /* ignore corrupt row */ } }
  cache = {}
  for (const k of Object.keys(DEFAULTS)) cache[k] = merge(DEFAULTS[k], stored[k] || {})
  cacheAt = Date.now()
  return cache
}

export const getSettings = load
export const getSection = async (name) => (await load())[name]

const getPath = (o, path) => path.split('.').reduce((a, k) => a?.[k], o)
function setPath(o, path, val) {
  const ks = path.split('.')
  let cur = o
  ks.slice(0, -1).forEach((k) => (cur = cur[k] = cur[k] || {}))
  cur[ks[ks.length - 1]] = val
}

export const maskSecrets = (name, value) => {
  const out = structuredClone(value)
  for (const p of SECRET_PATHS[name] || []) if (getPath(out, p)) setPath(out, p, MASK)
  return out
}

export async function saveSection(name, value) {
  if (!(name in DEFAULTS)) throw new Error('Unknown settings section')
  const current = (await load())[name]
  const next = structuredClone(value)
  // A masked secret means "unchanged".
  for (const p of SECRET_PATHS[name] || []) if (getPath(next, p) === MASK) setPath(next, p, getPath(current, p))
  const merged = merge(DEFAULTS[name], next)
  await rawQuery(
    'INSERT INTO app_settings (k, v) VALUES ($1,$2) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = NOW(3)',
    [name, JSON.stringify(merged)])
  invalidateSettings()
  return merged
}

// Signing key for login tokens: generated once and kept in the database (no JWT_SECRET env var).
let secretMem
export async function getJwtSecret() {
  if (secretMem) return secretMem
  const s = (await load()).security
  if (s.jwtSecret) return (secretMem = s.jwtSecret)
  const fresh = randomBytes(48).toString('hex')
  // INSERT IGNORE-style: if two instances race, the first writer wins and both then read the same value.
  await rawQuery("INSERT IGNORE INTO app_settings (k, v) VALUES ('security', $1)", [JSON.stringify({ jwtSecret: fresh })])
  invalidateSettings()
  const row = (await rawQuery("SELECT v FROM app_settings WHERE k = 'security'")).rows[0]
  let stored = {}
  try { stored = JSON.parse(row.v) } catch { /* fallthrough */ }
  if (!stored.jwtSecret) {
    stored.jwtSecret = fresh
    await rawQuery("UPDATE app_settings SET v = $1 WHERE k = 'security'", [JSON.stringify(stored)])
    invalidateSettings()
  }
  return (secretMem = stored.jwtSecret)
}

// Seeds the three starter plans on a brand-new installation (only while there are no plans at all).
export async function seedDefaultPlans() {
  const { rows } = await rawQuery('SELECT count(*) AS n FROM plans')
  if (rows[0].n > 0) return
  const { randomUUID } = await import('node:crypto')
  for (const p of DEFAULT_PLANS) {
    await rawQuery(
      `INSERT INTO plans (id, slug, name, tagline, price_monthly, price_yearly, trial_days, max_branches, max_users, max_products, features, highlights, popular, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [randomUUID(), p.slug, p.name, p.tagline, p.price_monthly, p.price_yearly, p.trial_days, p.max_branches, p.max_users, p.max_products,
        JSON.stringify(p.features), JSON.stringify(p.highlights), p.popular, p.sort_order])
  }
}
