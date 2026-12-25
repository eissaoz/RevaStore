import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { AppEnv } from '../server/env'
import { AppError } from '../server/errors'
import { api } from '../server/routes/api'

const app = new Hono<AppEnv>()
app.use('*', async (c, next) => {
  c.set('requestId', crypto.randomUUID())
  c.header('X-Request-Id', c.get('requestId'))
  if (c.req.path === '/api' || c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store')
  await next()
})
app.onError((error, c) => {
  const known = error instanceof AppError
  const status = known ? error.status : error instanceof HTTPException ? error.status : 500
  if (!known && status >= 500) console.error(JSON.stringify({ event: 'request_failed', requestId: c.get('requestId'), status }))
  return c.json({ error: {
    code: known ? error.code : status < 500 ? 'REQUEST_ERROR' : 'INTERNAL_ERROR',
    message: known ? error.message : status < 500 ? 'The request could not be processed.' : 'Something went wrong. Try again later.',
    requestId: c.get('requestId'),
  } }, status)
})
app.route('/api', api)
app.all('/api', () => { throw new AppError(404, 'NOT_FOUND', 'API endpoint not found.') })
app.all('/api/*', () => { throw new AppError(404, 'NOT_FOUND', 'API endpoint not found.') })
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))
export default app
