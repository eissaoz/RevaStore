import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { createDatabase } from '../src/server/db/client'
import { subscriptions } from '../src/server/db/schema'
import { loadDatabaseEnv, assertDevelopmentDatabase } from './database-env'

loadDatabaseEnv()
assertDevelopmentDatabase()
const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL_UNPOOLED })
const base = 'http://127.0.0.1:5173'
const email = `stage1-${crypto.randomUUID()}@example.invalid`
for (const path of ['/api/health', '/api/ready']) {
  const response = await fetch(base + path)
  assert.equal(response.status, 200, path)
  assert.deepEqual(await response.json(), { ok: true })
  console.log(`${path}: OK`)
}
try {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(base + '/api/subscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
    })
    assert.equal(response.status, 200)
  }
  assert.equal((await db.select().from(subscriptions).where(eq(subscriptions.email, email))).length, 1)
  console.log('Worker → Neon persistence and duplicate subscription: OK')
} finally { await db.delete(subscriptions).where(eq(subscriptions.email, email)) }
const missing = await fetch(base + '/api/missing')
assert.equal(missing.status, 404)
const body = await missing.json() as { error: { code: string } }
assert.equal(body.error.code, 'NOT_FOUND')
console.log('Unknown API route: JSON 404 OK; smoke fixture cleaned up.')
