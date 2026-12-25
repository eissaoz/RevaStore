import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { generateKeyPair, SignJWT } from 'jose'
import { sellerProfile, subject } from '../src/server/services/sellers'
import { sellerRegistration, sellerTermsVersion } from '../src/shared/api'
import { profiles, stores } from '../src/server/db/schema'
import app from '../src/worker/index'

test('registration requires name, agreement and matching passwords', () => {
  const input = { name: ' Seller ', email: 'SELLER@example.org', password: 'test-password', confirm: 'test-password', accepted: true }
  assert.equal(sellerRegistration.parse(input).email, 'seller@example.org')
  for (const patch of [{ name: ' ' }, { accepted: false }, { confirm: 'other' }, { email: 'invalid' }]) {
    assert.equal(sellerRegistration.safeParse({ ...input, ...patch }).success, false)
  }
})

test('registration rejects unsigned identity and client-supplied user fields', async () => {
  const env = { NEON_AUTH_BASE_URL: 'https://dev.neon.tech/db/auth' }
  const input = { sessionId: crypto.randomUUID(), terms: sellerTermsVersion }
  const post = (body: object) => app.request('/api/seller/registration', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }, env)
  assert.equal((await post(input)).status, 401)
  assert.equal((await post({ ...input, userId: crypto.randomUUID() })).status, 400)
  assert.equal((await post({ ...input, terms: 'outdated' })).status, 400)
})

test('only valid branch signatures with a current expiry resolve a subject', async () => {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA')
  const id = crypto.randomUUID()
  const sign = (exp: string) => new SignJWT({}).setProtectedHeader({ alg: 'EdDSA' }).setSubject(id).setExpirationTime(exp).sign(privateKey)
  const header = 'Bearer ' + await sign('1h')
  assert.equal(await subject(header, '', async () => publicKey), id)
  await assert.rejects(subject('Bearer ' + await sign('-1h'), '', async () => publicKey))
  await assert.rejects(subject(header, '', async () => (await generateKeyPair('EdDSA')).publicKey))
})

test('verified registration is repeatable, requires a live matching session and never creates a store', async () => {
  const client = new PGlite()
  try {
    const db = drizzle(client)
    await migrate(db, { migrationsFolder: './drizzle' })
    const user = crypto.randomUUID()
    const session = crypto.randomUUID()
    await client.exec(`
      create schema neon_auth;
      create table neon_auth."user"(id uuid primary key, name text, "emailVerified" boolean, banned boolean);
      create table neon_auth.session(id uuid primary key, "userId" uuid, "expiresAt" timestamptz, "impersonatedBy" uuid);
      insert into neon_auth."user" values ('${user}', 'Seller', false, false);
      insert into neon_auth.session values ('${session}', '${user}', now() + interval '1 hour', null);
    `)
    const register = (accept = true) => sellerProfile(db, user, session, accept)
    await assert.rejects(register(), /sign in again/)
    await client.exec('update neon_auth."user" set "emailVerified" = true')
    await assert.rejects(sellerProfile(db, user, crypto.randomUUID(), true), /sign in again/)
    assert.deepEqual(await register(false), { registered: false })
    assert.equal((await db.select().from(profiles)).length, 0)
    assert.deepEqual(await register(), { registered: true })
    assert.deepEqual(await register(), { registered: true })
    const rows = await db.select().from(profiles)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].sellerTermsVersion, sellerTermsVersion)
    assert.equal(rows[0].authSubject, user)
    assert.equal((await db.select().from(stores)).length, 0)
    await client.exec('delete from neon_auth.session')
    await assert.rejects(register(), /sign in again/)
  } finally { await client.close() }
})
