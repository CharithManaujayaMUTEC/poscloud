import { ensurePlatformSchema, ensureTenantSchema, rawQuery, getPool } from '../api/_lib/db.js'

if (!process.env.DATABASE_URL) {
  console.log('[migrate] DATABASE_URL not set - skipping.')
  process.exit(0)
}
try {
  await ensurePlatformSchema()
  // Bring every existing business's tables up to date as well.
  const { rows } = await rawQuery('SELECT prefix FROM tenants WHERE provisioned = 1')
  for (const t of rows) await ensureTenantSchema(t.prefix)
  console.log(`[migrate] Platform + ${rows.length} business schema(s) are up to date.`)
} catch (e) {
  console.error('[migrate] FAILED:', e.message)
  process.exitCode = 1
} finally {
  await getPool().end()
}
