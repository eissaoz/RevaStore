import type { Context } from 'hono'
import type { z } from 'zod'
import { AppError } from './errors'

export async function parseJson<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  if (c.req.header('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send a JSON request body.')
  }
  let body: unknown
  try { body = await c.req.json() } catch { throw new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON.') }
  const result = schema.safeParse(body)
  if (!result.success) throw new AppError(400, 'VALIDATION_ERROR', 'Check the supplied fields and try again.')
  return result.data
}
