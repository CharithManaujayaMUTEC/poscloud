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
    signupOpen: true, publicUrl: '', metaPixelId: '', termsText: '', privacyText: '',
    purchaseNotice: 'All subscription fees are non-refundable.\nKeep your own backups and records. We are not responsible for lost or unsynced data.\nThe service is provided as is, with no guarantee of uptime. We pay no compensation for losses.',
  },
  billing: {
    taxPercent: 0, taxLabel: 'Tax', graceDays: 3, invoicePrefix: 'INV-',
    allowTrialWithoutPayment: true, yearlyMonthsFree: 2,
    promo: { enabled: true, percent: 10, label: 'Christmas offer', endsAt: '2026-12-31' },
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
      subtitle: 'Sales, stock, staff and profit in one place. Works offline too.',
      primaryCta: 'Start free trial', secondaryCta: 'See pricing',
      points: ['No developer needed', 'Online in minutes', 'Sells offline, syncs later', 'English · සිංහල · தமிழ்'],
      image: '',
    },
    nodev: {
      eyebrow: 'No developer needed', title: 'Live in minutes', highlight: 'minutes',
      text: '',
      items: [
        { icon: 'store', title: 'Buy a plan', text: 'Pick a plan and pay.' },
        { icon: 'users', title: 'Add your details', text: 'Shop, products, staff.' },
        { icon: 'cart', title: 'Go online', text: 'Sell from any device.' },
        { icon: 'leaf', title: 'Works offline', text: 'Syncs when back online.' },
      ],
    },
    trust: { label: 'Trusted by', names: [] },
    stats: { title: '', highlight: '', text: '', button: 'See how it works', items: [] },
    pricing: { title: 'Simple pricing', text: 'Pick a plan. Cancel any time.' },
    features: {
      eyebrow: 'Everything included', title: 'All you need to run your shop', text: '',
      items: [
        { icon: 'cart', title: 'Fast offline POS', text: 'Keep selling without internet.' },
        { icon: 'boxes', title: 'Stock & expiry', text: 'Batches and expiry alerts.' },
        { icon: 'clock', title: 'Shifts & cash drawer', text: 'Open, close, reconcile.' },
        { icon: 'trend', title: 'Sales & profit', text: 'Daily and monthly insights.' },
        { icon: 'wallet', title: 'Expenses', text: 'Recurring costs on autopilot.' },
        { icon: 'shield', title: 'Roles & activity log', text: 'Know who did what.' },
        { icon: 'receipt', title: 'Your own branding', text: 'Logo, colours, receipts.' },
        { icon: 'store', title: 'Multiple branches', text: 'Many shops, one account.' },
        { icon: 'barcode', title: 'Barcodes & labels', text: 'Scan and print labels.' },
        { icon: 'users', title: 'English, Sinhala & Tamil', text: 'Product names in 3 languages.' },
        { icon: 'receipt', title: 'Returns & refunds', text: 'Handle returns, restock easily.' },
        { icon: 'leaf', title: 'Works on any device', text: 'Phone, tablet or computer.' },
      ],
    },
    steps: { title: '', items: [] },
    testimonials: [],
    faq: [
      { q: 'Does it work without internet?', a: 'Yes. Sales are saved on the device and sync when you are back online.' },
      { q: 'Can I manage several branches?', a: 'Yes. Plans include one or more branches.' },
      { q: 'How do I pay?', a: 'Online by card, or by bank transfer.' },
      { q: 'What if my plan ends?', a: 'A short grace period, then the POS locks. Your data stays safe.' },
      { q: 'Can I change plans later?', a: 'Yes, any time from the Billing page.' },
    ],
    cta: { title: 'Ready to simplify your shop?', text: '', button: 'Get started' },
    company: {
      enabled: true, name: 'CigmaLabs', url: 'https://www.cigmalabs.com/', email: 'cygmalabs@gmail.com',
      eyebrow: 'Built by CigmaLabs', title: 'A product of CigmaLabs', highlight: 'CigmaLabs',
      text: 'A digital agency building web apps, e-commerce and business software.',
      services: ['Software Engineering', 'Websites & Web Apps', 'Mobile Apps', 'Cloud & DevOps', 'AI & Data', '24/7 Support'],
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

// A running sale: a percentage off new purchases of every paid plan until the end of `endsAt` (Sri Lanka time).
export function activePromo(settings) {
  const p = settings.billing?.promo
  const pct = Number(p?.percent)
  if (!p?.enabled || !(pct > 0 && pct < 100)) return null
  if (p.endsAt && /^\d{4}-\d{2}-\d{2}$/.test(p.endsAt) && Date.now() > Date.parse(`${p.endsAt}T23:59:59+05:30`)) return null
  return { percent: pct, label: String(p.label || 'Special offer').slice(0, 60), endsAt: p.endsAt || '' }
}
