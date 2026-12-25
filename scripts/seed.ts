import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { loadDatabaseEnv, migrationUrl, assertDevelopmentDatabase } from './database-env'
import { profiles, stores, products, inventory } from '../src/server/db/schema'
import { developmentSeller, developmentStore, developmentProducts } from '../src/server/db/seed-data'

loadDatabaseEnv()
assertDevelopmentDatabase()
const db = drizzle(neon(migrationUrl()))
// One atomic batch; repeat runs never overwrite existing records or stock.
await db.batch([
  db.insert(profiles).values(developmentSeller).onConflictDoNothing(),
  db.insert(stores).values(developmentStore).onConflictDoNothing(),
  db.insert(products).values(developmentProducts).onConflictDoNothing(),
  db.insert(inventory).values(developmentProducts.map((product) => ({ productId: product.id, onHand: 20 }))).onConflictDoNothing(),
])
console.log('Development fixtures seeded. No accounts, live stores, or payments were created.')
