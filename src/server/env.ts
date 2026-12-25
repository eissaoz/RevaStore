import { z } from 'zod'

export const databaseUrl = z.string().url().refine((value) => {
  const url = new URL(value)
  return ['postgres:', 'postgresql:'].includes(url.protocol) && Boolean(url.username && url.password && url.pathname.length > 1)
}, 'Expected a PostgreSQL connection URL with credentials and a database name')

export type Bindings = { ASSETS: Fetcher; APP_ENV?: 'development' | 'production' | 'test'; DATABASE_URL?: string; NEON_AUTH_BASE_URL?: string; RESEND_API_KEY?: string; AUTH_EMAIL_FROM?: string }
export type Principal = { profileId: string }
export type AppEnv = { Bindings: Bindings; Variables: { requestId: string; principal?: Principal } }
