import jwt from 'jsonwebtoken'
import { query } from './db.js'
import { getJwtSecret } from './settings.js'
import { ALL_PERMISSIONS } from '../../shared/permissions.js'

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

// Long-lived so cashiers stay signed in through a whole offline shift.
export const signToken = async (uid, tid, opts = {}) => jwt.sign({ uid, tid, ...(opts.imp ? { imp: 1 } : {}) }, await getJwtSecret(), { expiresIn: opts.expiresIn || '30d' })
export const signAdminToken = async (aid) => jwt.sign({ aid, k: 'admin' }, await getJwtSecret(), { expiresIn: '12h' })

export async function verifyToken(req) {
  const h = req.headers.authorization || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : null
  if (!token) throw new HttpError(401, 'Not signed in')
  try {
    return jwt.verify(token, await getJwtSecret())
  } catch {
    throw new HttpError(401, 'Session expired')
  }
}

// Plan feature flag -> the permissions it unlocks. A plan without the feature hides and blocks those permissions.
const FEATURE_PERMS = {
  finance: ['finance.view', 'finance.manage'],
  sales_analytics: ['sales.view'],
  shifts: ['shifts.operate', 'shifts.view', 'shifts.manage'],
  activity_log: ['logs.view'],
  custom_roles: ['roles.manage'],
}
export function planPermissions(perms, plan) {
  const blocked = new Set()
  for (const [feat, list] of Object.entries(FEATURE_PERMS)) if (plan && plan.features && plan.features[feat] === false) list.forEach((p) => blocked.add(p))
  return perms.filter((p) => !blocked.has(p))
}

export const parsePerms = (p) => (typeof p === 'string' ? JSON.parse(p) : p || [])

export function publicUser(u, plan) {
  const perms = u.is_system ? ALL_PERMISSIONS : parsePerms(u.permissions)
  return {
    id: u.id,
    username: u.username,
    fullName: u.full_name,
    active: !!u.active,
    branchId: u.branch_id,
    roleId: u.role_id,
    roleName: u.role_name,
    permissions: planPermissions(perms, plan),
  }
}

// Must run inside runInTenant().
export async function loadUser(userId, plan) {
  const { rows } = await query(
    `SELECT u.id, u.username, u.full_name, u.active, u.branch_id, u.role_id,
            r.name AS role_name, r.is_system, r.permissions
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
    [userId],
  )
  return rows[0] ? publicUser(rows[0], plan) : null
}

export const can = (user, perm) => user.permissions.includes(perm)

export function requirePerm(user, ...perms) {
  if (!perms.some((p) => can(user, p))) throw new HttpError(403, 'You do not have permission to do that (it may not be part of your plan)')
}

// Branch-restricted users may only touch their own branch.
export function requireBranchAccess(user, branchId) {
  if (user.branchId && user.branchId !== branchId) throw new HttpError(403, 'Not allowed for this branch')
}
