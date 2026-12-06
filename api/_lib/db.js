import mysql from 'mysql2/promise'
import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { SCHEMA_STATEMENTS, COLUMN_MIGRATIONS, TENANT_TABLES } from './schema.js'
import { PLATFORM_STATEMENTS, PLATFORM_COLUMN_MIGRATIONS } from './platformSchema.js'

export const uid = () => randomUUID()

// ---------------------------------------------------------------------------------------------
// Multi-tenancy: every business (tenant) gets its own set of tables in the shared database, named
// t_<id>_<table> (products -> t_ab12cd34_products). The POS code keeps writing plain SQL such as
// "SELECT * FROM products"; while a request runs inside runInTenant() the table names are rewritten
// to that tenant's prefix, so one business can never read or write another business's rows.
// Platform tables (plans, tenants, invoices, settings...) are always accessed with the raw helpers.
// ---------------------------------------------------------------------------------------------
const als = new AsyncLocalStorage()
export const runInTenant = (prefix, fn) => als.run({ prefix }, fn)
export const currentPrefix = () => als.getStore()?.prefix || null

const NAMES = [...TENANT_TABLES].sort((a, b) => b.length - a.length).join('|')
const TABLE_RE = new RegExp(String.raw`\b(FROM|JOIN|INTO|UPDATE|TABLE(?:\s+IF\s+NOT\s+EXISTS)?|REFERENCES)(\s+)(${NAMES})\b`, 'gi')
export const rewriteTables = (sql, prefix) => (prefix ? sql.replace(TABLE_RE, (_, kw, sp, t) => `${kw}${sp}${prefix}${t}`) : sql)

let pool
export function getPool() {
  if (!pool) {
    const raw = process.env.DATABASE_URL
    if (!raw) throw new Error('DATABASE_URL is not set')
    const u = new URL(raw)
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname)
    pool = mysql.createPool({
      host: u.hostname,
      port: Number(u.port) || 3306,
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.slice(1),
      // Hosted databases use TLS. Provide the provider's CA certificate in DB_SSL_CA (PEM text) to verify it;
      // DB_SSL_INSECURE=true skips certificate verification (encrypted, but not authenticated).
      ssl: local ? undefined
        : process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA.replace(/\n/g, '\n') }
        : { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' },
      connectionLimit: 3, // serverless: keep small
      decimalNumbers: true,
      timezone: 'Z',
      charset: 'utf8mb4',
    })
    pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"))
  }
  return pool
}

// Accepts $1-style placeholders (reused / out-of-order allowed) and strips Postgres-style ::casts.
function prep(sql, params = [], prefix) {
  const values = []
  const text = rewriteTables(sql, prefix)
    .replace(/::\w+(\[\])?/g, '')
    .replace(/\$(\d+)/g, (_, n) => (values.push(params[n - 1]), '?'))
  return [text, values]
}
async function run(conn, sql, params, prefix) {
  const [text, values] = prep(sql, params, prefix)
  const [res] = await conn.query(text, values)
  return Array.isArray(res) ? { rows: res, affectedRows: res.length } : { rows: [], affectedRows: res.affectedRows, insertId: res.insertId }
}

// Tenant-aware (used by all POS code). Outside runInTenant() it behaves like rawQuery.
export const query = (sql, params) => run(getPool(), sql, params, currentPrefix())
// Platform tables: never rewritten.
export const rawQuery = (sql, params) => run(getPool(), sql, params, null)

async function withTx(fn, prefixOf) {
  const conn = await getPool().getConnection()
  const c = { query: (sql, params) => run(conn, sql, params, prefixOf()) }
  try {
    await conn.beginTransaction()
    const out = await fn(c)
    await conn.commit()
    return out
  } catch (e) {
    await conn.rollback().catch(() => {})
    throw e
  } finally {
    conn.release()
  }
}
export const tx = (fn) => withTx(fn, currentPrefix)
export const rawTx = (fn) => withTx(fn, () => null)

// Same-connection advisory lock.
export async function withLock(name, fn, seconds = 10) {
  const conn = await getPool().getConnection()
  try {
    await conn.query('SELECT GET_LOCK(?, ?)', [name, seconds])
    return await fn()
  } finally {
    await conn.query('SELECT RELEASE_LOCK(?)', [name]).catch(() => {})
    conn.release()
  }
}

export const isDup = (e) => e?.code === 'ER_DUP_ENTRY'
const PERMANENT = new Set([
  'ER_DUP_ENTRY', 'ER_NO_REFERENCED_ROW_2', 'ER_ROW_IS_REFERENCED_2', 'ER_BAD_NULL_ERROR',
  'ER_CHECK_CONSTRAINT_VIOLATED', 'ER_DATA_TOO_LONG', 'ER_TRUNCATED_WRONG_VALUE', 'ER_WARN_DATA_OUT_OF_RANGE',
])
export const isConstraintError = (e) => PERMANENT.has(e?.code)

async function migrateColumns(list, prefix) {
  for (const [table, column, ddl] of list) {
    const t = `${prefix}${table}`
    const r = await rawQuery(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = $1 AND column_name = $2`, [t, column])
    // ';;' separates steps (TiDB cannot add a column and an index on it in one ALTER)
    if (!r.rows.length) for (const s of rewriteTables(ddl, prefix).split(';;')) await rawQuery(s)
  }
}

// ---- platform schema (plans, tenants, invoices, settings...) ----
let platformReady
export function ensurePlatformSchema() {
  if (!platformReady) {
    platformReady = (async () => {
      for (const stmt of PLATFORM_STATEMENTS) await rawQuery(stmt)
      await migrateColumns(PLATFORM_COLUMN_MIGRATIONS, '')
    })().catch((e) => { platformReady = null; throw e })
  }
  return platformReady
}

// ---- one business's tables ----
const tenantReady = new Map()
export function ensureTenantSchema(prefix) {
  if (!tenantReady.has(prefix)) {
    tenantReady.set(prefix, (async () => {
      for (const stmt of SCHEMA_STATEMENTS) await rawQuery(rewriteTables(stmt, prefix))
      await migrateColumns(COLUMN_MIGRATIONS, prefix)
    })().catch((e) => { tenantReady.delete(prefix); throw e }))
  }
  return tenantReady.get(prefix)
}
export const forgetTenantSchema = (prefix) => tenantReady.delete(prefix)

// Removes every table of a business (used when a business is deleted).
export async function dropTenantTables(prefix) {
  const conn = await getPool().getConnection()
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0')
    for (const t of [...TENANT_TABLES].reverse()) await conn.query(`DROP TABLE IF EXISTS \`${prefix}${t}\``)
    await conn.query('SET FOREIGN_KEY_CHECKS = 1')
  } finally {
    conn.release()
  }
  forgetTenantSchema(prefix)
}
