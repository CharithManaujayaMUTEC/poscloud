const BASE = process.env.BASE || 'http://localhost:3001/api'
let fails = 0; const ok = (c, m) => { console.log(c ? '  ok  ' : '  FAIL', m); if (!c) fails++ }
async function call(method, path, body, token) {
  const r = await fetch(`${BASE}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  let d = null; try { d = await r.json() } catch {}
  return { status: r.status, d }
}
const A = (await call('POST', 'admin/setup', { name: 'R', email: 'r@example.com', password: 'password123' })).d.token
const pro = (await call('GET', 'site/config')).d.plans.find((p) => p.price_monthly > 0)
const mk = async (ws) => { await call('POST', 'admin/tenants', { businessName: ws + ' Shop', ownerName: 'O', email: ws + '@example.com', workspace: ws, password: 'secret1234', planId: pro.id, months: 12 }, A); return (await call('POST', 'auth/login', { workspace: ws, username: 'owner', password: 'secret1234' })).d.token }
const [TA, TB] = [await mk('brand-a'), await mk('brand-b')]
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
let g = await call('GET', 'branding', undefined, TA)
ok(g.status === 200 && g.d.name === 'brand-a Shop' && g.d.receipt.footer.includes('Thank you'), 'defaults use the business name: ' + g.d?.name)
const put = await call('PUT', 'branding', { ...g.d, name: 'Spice Hub', color: '#6d3ff2', logo: png, address: '1 Main St', receipt: { ...g.d.receipt, paper: '58', footer: 'See you soon', showTaxId: true }, background: { mode: 'color', color: '#fff7e6', image: '' }, documents: { note: 'Internal' } }, TA)
ok(put.status === 200 && put.d.color === '#6d3ff2' && put.d.receipt.paper === '58', 'saved')
g = await call('GET', 'branding', undefined, TA)
ok(g.d.name === 'Spice Hub' && g.d.logo === png && g.d.receipt.footer === 'See you soon' && g.d.background.mode === 'color' && g.d.documents.note === 'Internal', 'reloads exactly what was saved')
ok((await call('GET', 'branding', undefined, TB)).d.name === 'brand-b Shop', 'other business unaffected (isolation)')
ok((await call('PUT', 'branding', { logo: 'http://evil/x.png' }, TA)).status === 400, 'non-image logo rejected')
ok((await call('PUT', 'branding', { color: 'red' }, TA)).d.color === '#2f8a4f', 'invalid colour falls back')
ok((await call('GET', 'branding')).status === 401, 'requires sign-in')
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
