import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { databaseUrl } from '../src/server/env'

export function loadDatabaseEnv() {
  // Never implicitly load a production file. Explicit process env takes precedence.
  const file = process.env.REVA_ENV_FILE ?? '.env.local'
  if (existsSync(file)) loadEnvFile(file)
}
export function migrationUrl() {
  const result = databaseUrl.safeParse(process.env.DATABASE_URL_UNPOOLED)
  if (!result.success) throw new Error('Set DATABASE_URL_UNPOOLED in .env.local (see .env.example).')
  if (new URL(result.data).hostname.includes('-pooler')) throw new Error('Migrations require the direct, unpooled database URL.')
  return result.data
}
export function assertDevelopmentDatabase() {
  if (process.env.APP_ENV !== 'development' || process.env.NEON_BRANCH !== 'development') {
    throw new Error('Seeding requires APP_ENV=development and NEON_BRANCH=development.')
  }
  const allowedHost = process.env.DEV_DATABASE_HOST
  if (!allowedHost || new URL(migrationUrl()).hostname !== allowedHost) {
    throw new Error('DEV_DATABASE_HOST must match the verified development branch direct endpoint.')
  }
}

export function assertMigrationTarget() {
  if (process.env.APP_ENV === 'development') return assertDevelopmentDatabase()
  if (process.env.APP_ENV !== 'production' || process.env.NEON_BRANCH !== 'main' ||
      process.env.ALLOW_PRODUCTION_MIGRATIONS !== 'true') {
    throw new Error('Production migrations require APP_ENV=production, NEON_BRANCH=main and explicit opt-in.')
  }
  const host = new URL(migrationUrl()).hostname
  if (host !== process.env.PRODUCTION_DATABASE_HOST || host === process.env.DEV_DATABASE_HOST ||
      host === 'ep-fancy-wave-bhtmn901.c-10.eu-central-1.aws.neon.tech') {
    throw new Error('PRODUCTION_DATABASE_HOST must match the verified main branch direct endpoint.')
  }
}
