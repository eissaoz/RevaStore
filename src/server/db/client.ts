import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { databaseUrl, type Bindings } from '../env'
import { AppError } from '../errors'
import * as schema from './schema'

// Later checkout must use atomic SQL/batches or a request-scoped interactive connection.
export function createDatabase(env: Pick<Bindings, 'DATABASE_URL'>) {
  const result = databaseUrl.safeParse(env.DATABASE_URL)
  if (!result.success) throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not configured.')
  return drizzle(neon(result.data), { schema })
}
export type Database = ReturnType<typeof createDatabase>
