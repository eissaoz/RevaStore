import { sql, type SQL } from 'drizzle-orm'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { z } from 'zod'
import type { Bindings } from '../env'

import { AppError } from '../errors'
import { sellerTermsVersion } from '../../shared/api'

export function authURL(env: Pick<Bindings, 'NEON_AUTH_BASE_URL'>) {
  const url = env.NEON_AUTH_BASE_URL
  if (!url || !/^https:\/\/[a-z0-9.-]+\.neon\.tech\/[\w-]+\/auth$/.test(url)) {
    throw new AppError(503, 'AUTH_UNAVAILABLE', 'Seller sign-up is unavailable. Please try again later.')
  }
  return url
}

const keys = new Map<string, JWTVerifyGetKey>()
const unauthorized = () => new AppError(401, 'SESSION_REQUIRED', 'Please sign in again to continue.')

export async function subject(header: string | undefined, url: string, resolver?: JWTVerifyGetKey) {
  const token = header?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/)?.[1]
  if (!token || token.length > 8192) throw unauthorized()
  const key = resolver ?? keys.get(url) ?? createRemoteJWKSet(new URL(url + '/.well-known/jwks.json'))
  if (!resolver) keys.set(url, key)
  try {
    // Each development/production branch has its own pinned signing-key endpoint.
    const { payload } = await jwtVerify(token, key, { algorithms: ['EdDSA'], requiredClaims: ['exp', 'sub'] })
    return z.string().uuid().parse(payload.sub)
  } catch { throw unauthorized() }
}

// Read the current provider identity and session in the same statement as the
// profile write. A client-supplied session ID only narrows the signed subject.
export async function sellerProfile(db: { execute(query: SQL): PromiseLike<{ rows: { registered?: unknown }[] }> }, userId: string, sessionId: string, accept: boolean) {
  const result = await db.execute(sql`
    with identity as (
      select u.id::text as subject, trim(u.name) as name
      from neon_auth."user" u join neon_auth.session s on s."userId" = u.id
      where u.id = ${userId} and s.id = ${sessionId} and s."expiresAt" > now()
        and u."emailVerified" and u.banned is not true and s."impersonatedBy" is null
        and length(trim(u.name)) between 1 and 100
    ), saved as (
      insert into profiles (auth_subject, display_name, seller_terms_version, seller_accepted_at)
      select subject, name, ${sellerTermsVersion}, now() from identity where ${accept}
      on conflict (auth_subject) do update set seller_terms_version = excluded.seller_terms_version,
        seller_accepted_at = excluded.seller_accepted_at, updated_at = now()
      where profiles.seller_terms_version is distinct from excluded.seller_terms_version
      returning id
    )
    select exists(select 1 from saved) or exists(
      select 1 from profiles where auth_subject = identity.subject and seller_terms_version = ${sellerTermsVersion}
    ) as registered from identity
  `)
  if (!result.rows.length) throw unauthorized()
  return { registered: result.rows[0].registered === true }
}
