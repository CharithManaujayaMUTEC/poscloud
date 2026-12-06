import { useEffect } from 'react'

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '—')
export const fmtDT = (d) => (d ? new Date(d).toLocaleString() : '—')
export const statusTone = (s) => ({ active: 'ok', paid: 'ok', trial: 'info', pending: 'warn', awaiting_review: 'warn', past_due: 'bad', suspended: 'bad', cancelled: 'bad', failed: 'bad', sent: 'ok', skipped: 'warn' }[s] || '')

export const Pill = ({ s, children }) => <span className={`pill ${statusTone(s)}`}>{children || String(s).replace('_', ' ')}</span>

export function Head({ title, sub, children }) {
  return <div className="a-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="gap">{children}</div></div>
}

export function Field({ label, hint, children }) {
  return <label className="a-f"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
}

export function Check({ checked, onChange, children }) {
  return <label className="a-chk"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>
}

export function Alert({ kind = 'info', children }) {
  return children ? <div className={`a-alert ${kind}`}>{children}</div> : null
}

export function Modal({ title, onClose, wide, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="a-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`a-modal ${wide ? 'wide' : ''}`}>
        <div className="a-modal-head"><h2 style={{ margin: 0 }}>{title}</h2><button className="a-x" onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  )
}

// Immutable deep-set helper for settings forms: set(obj, 'payhere.enabled', true)
export function setIn(obj, path, val) {
  const ks = path.split('.')
  const copy = Array.isArray(obj) ? [...obj] : { ...obj }
  let cur = copy
  for (let i = 0; i < ks.length - 1; i++) {
    cur[ks[i]] = Array.isArray(cur[ks[i]]) ? [...cur[ks[i]]] : { ...cur[ks[i]] }
    cur = cur[ks[i]]
  }
  cur[ks[ks.length - 1]] = val
  return copy
}
export const getIn = (obj, path) => path.split('.').reduce((a, k) => a?.[k], obj)
