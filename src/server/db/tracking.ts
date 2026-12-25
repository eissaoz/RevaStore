import { and, eq, gt, isNull, notInArray, sql } from 'drizzle-orm'
import { orderAccessTokens as links, orders } from './schema'

// Use with an inner join on orders. Never grant access by reference alone.
export function activeTrackingLink(tokenHash: string) {
  return and(
    eq(links.orderId, orders.id),
    eq(links.tokenHash, tokenHash),
    isNull(links.revokedAt),
    gt(links.expiresAt, sql`now()`),
    notInArray(orders.fulfillmentStatus, ['completed', 'cancelled']),
  )
}
