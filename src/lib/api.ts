import type { z } from 'zod'
import { apiErrorSchema } from '../shared/api'

export class ApiClientError extends Error {
  constructor(public status: number, public code: string, message: string, public requestId?: string) {
    super(message)
    this.name = 'ApiClientError'
  }
}
export async function apiRequest<T>(path: `/api/${string}`, schema: z.ZodType<T>, options: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/')) throw new Error('Expected a same-origin API path.')
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let response: Response
  try { response = await fetch(path, { ...options, headers, credentials: 'same-origin' }) } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to connect. Check your connection and try again.')
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body)
    throw new ApiClientError(response.status, parsed.success ? parsed.data.error.code : 'REQUEST_FAILED',
      parsed.success ? parsed.data.error.message : 'The request failed. Try again.',
      parsed.success ? parsed.data.error.requestId : response.headers.get('X-Request-Id') ?? undefined)
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw new ApiClientError(response.status, 'INVALID_RESPONSE', 'The server returned an unexpected response.')
  return parsed.data
}
