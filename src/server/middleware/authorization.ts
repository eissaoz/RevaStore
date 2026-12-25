import { createMiddleware } from 'hono/factory'
import type { AppEnv, Principal } from '../env'
import { AppError } from '../errors'

// Fail closed until Stage 2 installs session verification. Never trust a body/header identity.
export const requirePrincipal = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('principal')) throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
  await next()
})
export function assertOwner(principal: Principal, ownerId: string) {
  if (principal.profileId !== ownerId) throw new AppError(403, 'FORBIDDEN', 'You do not have access to this resource.')
}
