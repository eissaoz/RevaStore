import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import { migrate } from 'drizzle-orm/neon-serverless/migrator'
import { loadDatabaseEnv, migrationUrl, assertMigrationTarget } from './database-env'
import { checkHistory, config } from './migration-history'

loadDatabaseEnv()
assertMigrationTarget()
const verifyOnly = process.argv.includes('--verify')
neonConfig.webSocketConstructor = WebSocket
const pool = new Pool({ connectionString: migrationUrl() })
try {
  // Use one direct session throughout. Closing it releases the advisory lock
  // even when a migration fails and the transaction is rolled back.
  const client = await pool.connect()
  try {
    const lock = await client.query("select pg_try_advisory_lock(hashtext('reva:migrations')) as acquired")
    if (!lock.rows[0]?.acquired) throw new Error('Another REVA migration job is running.')
    async function history() {
      const table = await client.query("select to_regclass('drizzle.__drizzle_migrations') as name")
      if (!table.rows[0]?.name) return []
      return (await client.query('select created_at, hash from drizzle.__drizzle_migrations order by id')).rows
    }
    checkHistory(await history(), verifyOnly)
    if (!verifyOnly) {
      await migrate(drizzle(client), config)
      checkHistory(await history(), true)
    }
    console.log('Database migration history matches local SQL.')
  } finally { client.release(true) }
} finally { await pool.end() }
