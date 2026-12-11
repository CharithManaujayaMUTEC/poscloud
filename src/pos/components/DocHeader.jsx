import { useBranding } from '../lib/branding.js'

// Business header printed at the top of receipts and reports, driven by Settings > Branding.
export default function DocHeader({ branch, branding }) {
  const live = useBranding()
  const b = branding || live
  const r = b.receipt
  const name = b.name || localStorage.getItem('pos.business') || ''
  return (
    <>
      {r.showLogo && b.logo && <img className="r-logo" src={b.logo} alt="" />}
      {r.showName && name && <div className="r-center"><b className="r-title">{name}</b></div>}
      {r.showTagline && b.tagline && <div className="r-center">{b.tagline}</div>}
      {r.showBranch && branch?.name && <div className="r-center">{branch.name}</div>}
      {r.showAddress && (b.address || branch?.address) && <div className="r-center">{b.address || branch.address}</div>}
      {r.showPhone && (b.phone || branch?.phone) && <div className="r-center">{b.phone || branch.phone}</div>}
      {r.showEmail && b.email && <div className="r-center">{b.email}</div>}
      {r.showTaxId && b.taxId && <div className="r-center">{b.taxId}</div>}
      {r.header && <div className="r-center" style={{ whiteSpace: 'pre-line' }}>{r.header}</div>}
    </>
  )
}
