import { createHash } from 'node:crypto'

const md5 = (s) => createHash('md5').update(s).digest('hex')
export const money = (n) => (Math.round(Number(n) * 100) / 100).toFixed(2)

// PayHere checkout (https://support.payhere.lk/api-&-mobile-sdk/payhere-checkout)
export function payhereForm({ cfg, invoice, tenant, baseUrl }) {
  const amount = money(invoice.total)
  const hash = md5(cfg.merchantId + invoice.id + amount + invoice.currency + md5(cfg.merchantSecret).toUpperCase()).toUpperCase()
  const [first, ...rest] = String(tenant.owner_name || 'Customer').split(' ')
  return {
    action: cfg.sandbox ? 'https://sandbox.payhere.lk/pay/checkout' : 'https://www.payhere.lk/pay/checkout',
    fields: {
      merchant_id: cfg.merchantId,
      return_url: `${baseUrl}/checkout/${invoice.pay_token}?returned=1`,
      cancel_url: `${baseUrl}/checkout/${invoice.pay_token}?cancelled=1`,
      notify_url: `${baseUrl}/api/site/payhere/notify`,
      order_id: invoice.id,
      items: String(invoice.description).slice(0, 120),
      currency: invoice.currency,
      amount,
      first_name: first || 'Customer',
      last_name: rest.join(' ') || '-',
      email: tenant.owner_email,
      phone: tenant.owner_phone || '0000000000',
      address: 'N/A',
      city: 'N/A',
      country: 'Sri Lanka',
      hash,
    },
  }
}

// PayHere calls notify_url server-to-server; only this signed call may mark an invoice as paid.
export function verifyPayhereNotify(cfg, b) {
  if (!b || !b.md5sig || !cfg.merchantSecret) return false
  const local = md5(String(b.merchant_id) + b.order_id + b.payhere_amount + b.payhere_currency + b.status_code + md5(cfg.merchantSecret).toUpperCase()).toUpperCase()
  return local === String(b.md5sig).toUpperCase() && String(b.merchant_id) === String(cfg.merchantId)
}
