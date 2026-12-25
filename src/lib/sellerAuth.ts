import { createAuthClient } from '@neon/auth'
import { apiRequest } from './api'
import { authConfig, sellerResult, sellerTermsVersion } from '../shared/api'

async function connect() {
  const { url } = await apiRequest('/api/auth/config', authConfig)
  return createAuthClient(url)
}

let client: ReturnType<typeof connect> | undefined
export function sellerAuth() {
  return client ??= connect().catch(error => {
    client = undefined
    throw error
  })
}

export async function checkSeller(accept = false) {
  const auth = await sellerAuth()
  const session = await auth.getSession()
  if (session.error) throw new Error('Session unavailable')
  if (!session.data) return null
  const { data } = await auth.token()
  if (!data?.token) throw new Error('Token unavailable')
  const { registered } = await apiRequest('/api/seller/registration', sellerResult, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + data.token },
    body: JSON.stringify({ sessionId: session.data.session.id, terms: accept ? sellerTermsVersion : undefined }),
  })
  return { registered, email: session.data.user.email }
}
