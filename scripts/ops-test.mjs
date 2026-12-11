// Exercises every sync operation type against a running API (empty DB). Prints each result.
const BASE = process.env.BASE || 'http://localhost:3001/api'
async function call(method, path, body, token) {
  const r = await fetch(`${BASE}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  let d = null; try { d = await r.json() } catch {}
  return { status: r.status, d }
}
const A = (await call('POST', 'admin/setup', { name: 'R', email: 'r@example.com', password: 'password123' })).d.token
const plans = (await call('GET', 'site/config')).d.plans
const pro = plans.find((p) => p.price_monthly > 0)
const t = await call('POST', 'admin/tenants', { businessName: 'Ops Shop', ownerName: 'O', email: 'o@example.com', phone: '', workspace: 'opsshop', password: 'secret1234', planId: pro.id, months: 12 }, A)
console.log('tenant', t.status, JSON.stringify(t.d).slice(0, 100))
const L = (await call('POST', 'auth/login', { workspace: 'opsshop', username: 'owner', password: 'secret1234' })).d
const T = L.token
const br = (await call('GET', 'branches', undefined, T)).d[0].id
const prod = (await call('POST', 'products', { code: 'P1', name: 'Rice', unit: 'kg', price: 100, cost: 60 }, T)).d
const id = () => crypto.randomUUID()
const push = async (label, type, payload) => {
  const r = await call('POST', 'sync/push', { branchId: br, deviceId: 'd1', ops: [{ opId: id(), type, payload, createdAt: new Date().toISOString() }] }, T)
  console.log(r.d?.results?.[0]?.ok ? '  ok  ' : '  FAIL', label, r.d?.results?.[0]?.error || r.status)
  return r
}
const now = () => new Date().toISOString()
const shiftId = id()
await push('stock.receive', 'stock.receive', { id: id(), productId: prod.id, qty: 50, receivedDate: '2026-01-01' })
await push('shift.open', 'shift.open', { id: shiftId, openingFloat: 1000, note: null, at: now() })
await push('shift.cash in', 'shift.cash', { shiftId, kind: 'in', amount: 200, reason: 'float', at: now() })
await push('shift.pause', 'shift.pause', { shiftId, at: now() })
await push('shift.resume', 'shift.resume', { shiftId, at: now() })
const orderId = id()
await push('order.create', 'order.create', { id: orderId, receiptNo: 'R-1', shiftId, paymentMethod: 'cash', tendered: 500, discount: 0, deviceId: 'd1', createdAt: now(), items: [{ productId: prod.id, name: 'Rice', unit: 'kg', qty: 2, unitPrice: 100 }] })
await push('order.amend', 'order.amend', { orderId, items: [{ productId: prod.id, name: 'Rice', unit: 'kg', qty: 1, unitPrice: 100 }] })
await push('stock.adjust', 'stock.adjust', { productId: prod.id, delta: -1, reason: 'spill' })
await push('log.event', 'log.event', { action: 'receipt.print', summary: 'printed' })
await push('shift.close', 'shift.close', { shiftId, counted: 1500, at: now() })
for (const p of ['orders', 'shifts/current', 'shifts', 'reports/summary', 'audit', 'users', 'roles', 'categories', 'dashboard']) {
  const r = await call('GET', p, undefined, T); console.log(r.status === 200 ? '  ok  ' : '  ' + r.status, 'GET', p, r.status !== 200 ? JSON.stringify(r.d).slice(0, 120) : '')
}
