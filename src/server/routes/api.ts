import { z } from 'zod'
import { deliverCode, verifiedEmailEvent } from '../services/auth-email'
import { authURL, sellerProfile, subject } from '../services/sellers'
import { Hono } from 'hono'
import { sql } from 'drizzle-orm'
import { bodyLimit } from 'hono/body-limit'
import { sellerSession, subscribeInput } from '../../shared/api'
import { createDatabase } from '../db/client'
import type { AppEnv } from '../env'
import { AppError } from '../errors'
import { parseJson } from '../validation'
import { subscribe } from '../services/subscriptions'

export const api = new Hono<AppEnv>()
api.use('*', bodyLimit({ maxSize: 16 * 1024, onError: () => { throw new AppError(413, 'BODY_TOO_LARGE', 'Request body is too large.') } }))
api.get('/health', (c) => c.json({ ok: true }))
api.get('/ready', async (c) => {
  try {
    await createDatabase(c.env).execute(sql`select s.id, i.variant_id, o.completed_at, t.token_hash from subscriptions s, inventory i, orders o, order_access_tokens t limit 0`)
    return c.json({ ok: true })
  } catch {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not ready.')
  }
})
api.post('/subscribe', async (c) => {
  const input = await parseJson(c, subscribeInput)
  await subscribe(createDatabase(c.env), input.email)
  return c.json({ ok: true })
})

api.get('/auth/config', c => c.json({ url: authURL(c.env) }))
api.post('/seller/registration', async c => {
  const input = await parseJson(c, sellerSession)
  const userId = await subject(c.req.header('Authorization'), authURL(c.env))
  return c.json(await sellerProfile(createDatabase(c.env), userId, input.sessionId, !!input.terms))
})

api.post('/auth/email', async c => {
  const from = z.string().email().safeParse(c.env.AUTH_EMAIL_FROM)
  if (!from.success || !c.env.RESEND_API_KEY) {
    throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Email delivery is not configured.')
  }
  const event = await verifiedEmailEvent(c.req.raw, authURL(c.env))
  await deliverCode(event, from.data, c.env.RESEND_API_KEY)
  return c.json({ ok: true })
})
