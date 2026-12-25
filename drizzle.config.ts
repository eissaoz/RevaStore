import { defineConfig } from 'drizzle-kit'
import { loadDatabaseEnv, migrationUrl } from './scripts/database-env'

loadDatabaseEnv()
export default defineConfig({
  dialect: 'postgresql', schema: './src/server/db/schema.ts', out: './drizzle',
  // Generating/checking migrations works without credentials.
  ...(process.env.DATABASE_URL_UNPOOLED ? { dbCredentials: { url: migrationUrl() } } : {}),
})
