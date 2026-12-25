import test from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/worker/index'
import { Hono } from 'hono'
import { requirePrincipal, assertOwner } from '../src/server/middleware/authorization'
import type { AppEnv } from '../src/server/env'
import { AppError } from '../src/server/errors'
import { subscribeInput, apiErrorSchema } from '../src/shared/api'

const env = { ASSETS: { fetch: async () => new Response('SPA') } as unknown as Fetcher, APP_ENV: 'test' as const }

test('liveness works without a database and includes a request ID', async () => {
  const response = await app.request('/api/health', {}, env)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true })
  assert.ok(response.headers.get('X-Request-Id'))
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
})

test('readiness fails honestly without configuration', async () => {
  const response = await app.request('/api/ready', {}, env)
  assert.equal(response.status, 503)
  assert.equal(apiErrorSchema.parse(await response.json()).error.code, 'DATABASE_UNAVAILABLE')
})

test('unknown API routes return JSON while frontend routes serve the SPA', async () => {
  for (const path of ['/api', '/api/missing']) {
    const response = await app.request(path, {}, env)
    assert.equal(response.status, 404)
    assert.equal(apiErrorSchema.parse(await response.json()).error.code, 'NOT_FOUND')
  }
  assert.equal(await (await app.request('/store', {}, env)).text(), 'SPA')
})

test('JSON validation rejects malformed, wrong-type and oversized bodies', async () => {
  const cases = [
    { body: '{', status: 400, code: 'INVALID_JSON' },
    { body: '{"email":42}', status: 400, code: 'VALIDATION_ERROR' },
    { body: '{"email":"invalid"}', status: 400, code: 'VALIDATION_ERROR' },
    { body: JSON.stringify({ email: 'a'.repeat(17000) }), status: 413, code: 'BODY_TOO_LARGE' },
  ]
  for (const item of cases) {
    const response = await app.request('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: item.body }, env)
    assert.equal(response.status, item.status)
    const body = apiErrorSchema.parse(await response.json())
    assert.equal(body.error.code, item.code)
    assert.equal(body.error.requestId, response.headers.get('X-Request-Id'))
  }
  const unsupported = await app.request('/api/subscribe', { method: 'POST', body: '{}' }, env)
  assert.equal(unsupported.status, 415)
})

test('valid subscriptions are not falsely acknowledged when database is absent', async () => {
  const response = await app.request('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"test@example.com"}' }, env)
  assert.equal(response.status, 503)
  assert.equal(subscribeInput.parse({ email: ' Test@Example.COM ' }).email, 'test@example.com')
})

test('authorization scaffolding fails closed and ignores spoofed identity headers', async () => {
  const protectedApp = new Hono<AppEnv>()
  protectedApp.use('*', requirePrincipal)
  protectedApp.get('/', (c) => c.json({ ok: true }))
  protectedApp.onError((error, c) => c.json({ ok: false }, error instanceof AppError ? error.status : 500))
  const response = await protectedApp.request('/', { headers: { 'X-User-Id': 'owner', Authorization: 'Bearer fake' } })
  assert.equal(response.status, 401)
  assert.throws(() => assertOwner({ profileId: 'a' }, 'b'), (error: unknown) => error instanceof AppError && error.status === 403)
  assert.doesNotThrow(() => assertOwner({ profileId: 'a' }, 'a'))
})
