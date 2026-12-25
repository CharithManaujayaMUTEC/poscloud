// The running sale (set in admin > Settings > Billing). cfg.billing.promo is null when no sale is active.
export const salePrice = (price, promo) => (promo && price > 0 ? Math.round(price * (100 - promo.percent)) / 100 : price)
export const endsText = (promo) => {
  if (!promo?.endsAt) return ''
  const d = new Date(`${promo.endsAt}T12:00:00`)
  return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
// wa.me link from a Sri Lankan number such as 0707000609 or +94 70 700 0609
export const waLink = (num, text) => {
  let d = String(num || '').replace(/\D/g, '')
  if (!d) return ''
  if (d.startsWith('0')) d = '94' + d.slice(1)
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
