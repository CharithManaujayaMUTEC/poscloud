import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { api, tokenStore, setUnauthorizedHandler, setBlockedHandler, NetworkError } from './api.js'
import { db } from './db.js'
import { startSync, syncNow } from './sync.js'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

const readJson = (k) => {
  try { return JSON.parse(localStorage.getItem(k)) } catch { return null }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readJson('pos.user'))
  const [subscription, setSubscription] = useState(() => readJson('pos.sub'))
  const [branchId, setBranch] = useState(localStorage.getItem('pos.branch'))
  const branches = useLiveQuery(async () => (await db.branches.toArray()).sort((a, b) => a.code.localeCompare(b.code)), [], [])

  const keepSub = (s) => {
    if (s) localStorage.setItem('pos.sub', JSON.stringify(s))
    else localStorage.removeItem('pos.sub')
    setSubscription(s || null)
  }

  const saveSession = useCallback((token, u, extra = {}) => {
    tokenStore.set(token)
    localStorage.setItem('pos.user', JSON.stringify(u))
    if (extra.business) localStorage.setItem('pos.business', extra.business.name)
    if (extra.subscription !== undefined) keepSub(extra.subscription)
    setUser(u)
    // Each business has its own local database: switching workspace on a device needs a fresh start.
    if (u.tenantId && localStorage.getItem('pos.tenant') !== u.tenantId) {
      localStorage.setItem('pos.tenant', u.tenantId)
      localStorage.removeItem('pos.branch')
      window.location.replace('/app/')
    }
  }, [])

  const logout = useCallback(() => {
    tokenStore.set(null)
    localStorage.removeItem('pos.user')
    setUser(null)
  }, [])

  useEffect(() => { setUnauthorizedHandler(logout) }, [logout])
  useEffect(() => { setBlockedHandler((s) => keepSub(s)) }, [])

  // "Open as owner" from the platform admin arrives as /app/#imp=<token>.
  useEffect(() => {
    const m = /#imp=([\w.-]+)/.exec(window.location.hash)
    if (!m) return
    history.replaceState(null, '', window.location.pathname)
    tokenStore.set(m[1])
    api.get('auth/me').then((r) => saveSession(m[1], { ...r.user, tenantId: r.user.tenantId }, { subscription: r.subscription, business: r.business }))
      .catch(() => tokenStore.set(null))
  }, [saveSession])

  // Pick a branch: the user's own, else the last one used, else the first available.
  useEffect(() => {
    if (!user) return
    let next = user.branchId || branchId
    if (!next || (branches.length && !branches.some((b) => b.id === next))) next = branches[0]?.id || next
    if (next && next !== branchId) {
      localStorage.setItem('pos.branch', next)
      setBranch(next)
      syncNow()
    }
  }, [user, branches, branchId])

  // Start background sync and refresh permissions / subscription whenever we are signed in and online.
  useEffect(() => {
    if (!user) return
    startSync()
    api.get('auth/me').then((r) => {
      const fresh = { ...r.user, tenantId: r.user.tenantId || user.tenantId }
      localStorage.setItem('pos.user', JSON.stringify(fresh))
      localStorage.setItem('pos.business', r.business.name)
      setUser(fresh)
      keepSub(r.subscription)
    }).catch((e) => { if (!(e instanceof NetworkError)) { /* 401 handled globally, 402 by the blocked handler */ } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  const value = useMemo(() => ({
    user,
    subscription,
    refreshSubscription: () => api.get('auth/me').then((r) => keepSub(r.subscription)).catch(() => {}),
    branches,
    branch: branches.find((b) => b.id === branchId) || null,
    branchId,
    setBranchId: (id) => {
      localStorage.setItem('pos.branch', id)
      setBranch(id)
      syncNow()
    },
    can: (p) => !!user?.permissions?.includes(p),
    canAny: (...ps) => ps.some((p) => user?.permissions?.includes(p)),
    saveSession,
    logout,
  }), [user, subscription, branches, branchId, saveSession, logout])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
