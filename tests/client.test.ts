import test from 'node:test'
import assert from 'node:assert/strict'
import { apiRequest, ApiClientError } from '../src/lib/api'
import { healthResponse } from '../src/shared/api'

test('client validates success and normalizes HTTP, malformed and network failures', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  assert.deepEqual(await apiRequest('/api/health', healthResponse), { ok: true })
  fetchMock.mock.mockImplementation(async () => Response.json({ error: { code: 'NO_ACCESS', message: 'Denied', requestId: 'request-1' } }, { status: 403 }))
  await assert.rejects(apiRequest('/api/health', healthResponse), (error: unknown) => error instanceof ApiClientError && error.status === 403 && error.requestId === 'request-1')
  fetchMock.mock.mockImplementation(async () => new Response('<html>Oops</html>'))
  await assert.rejects(apiRequest('/api/health', healthResponse), (error: unknown) => error instanceof ApiClientError && error.code === 'INVALID_RESPONSE')
  fetchMock.mock.mockImplementation(async () => { throw new TypeError('Network failed') })
  await assert.rejects(apiRequest('/api/health', healthResponse), (error: unknown) => error instanceof ApiClientError && error.code === 'NETWORK_ERROR')
})
