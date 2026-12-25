import test from 'node:test'
import assert from 'node:assert/strict'
import { assertDevelopmentDatabase, migrationUrl } from '../scripts/database-env'

test('database commands reject pooled migrations and non-development seed targets', () => {
  const saved = { ...process.env }
  try {
    process.env.DATABASE_URL_UNPOOLED = 'postgresql://user:password@dev-pooler.example.com/neondb'
    assert.throws(migrationUrl, /direct, unpooled/)
    process.env.DATABASE_URL_UNPOOLED = 'postgresql://user:password@dev.example.com/neondb'
    process.env.APP_ENV = 'production'
    process.env.NEON_BRANCH = 'development'
    process.env.DEV_DATABASE_HOST = 'dev.example.com'
    assert.throws(assertDevelopmentDatabase, /Seeding requires/)
    process.env.APP_ENV = 'development'
    process.env.DEV_DATABASE_HOST = 'other.example.com'
    assert.throws(assertDevelopmentDatabase, /must match/)
    process.env.DEV_DATABASE_HOST = 'dev.example.com'
    assert.doesNotThrow(assertDevelopmentDatabase)
  } finally {
    for (const key of ['DATABASE_URL_UNPOOLED', 'APP_ENV', 'NEON_BRANCH', 'DEV_DATABASE_HOST']) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
})

test('production migration requires main, opt-in and a distinct pinned host', async () => {
  const { assertMigrationTarget } = await import('../scripts/database-env')
  const saved = process.env
  try {
    process.env = { APP_ENV: 'production', NEON_BRANCH: 'main', DEV_DATABASE_HOST: 'dev.example.com',
      DATABASE_URL_UNPOOLED: 'postgresql://user:password@main.example.com/neondb' }
    assert.throws(assertMigrationTarget, /opt-in/)
    process.env.ALLOW_PRODUCTION_MIGRATIONS = 'true'
    assert.throws(assertMigrationTarget, /must match/)
    process.env.PRODUCTION_DATABASE_HOST = 'main.example.com'
    assert.doesNotThrow(assertMigrationTarget)
    process.env.NEON_BRANCH = 'development'
    assert.throws(assertMigrationTarget, /main/)
    process.env.NEON_BRANCH = 'main'
    process.env.DEV_DATABASE_HOST = 'main.example.com'
    assert.throws(assertMigrationTarget, /must match/)
  } finally { process.env = saved }
})
