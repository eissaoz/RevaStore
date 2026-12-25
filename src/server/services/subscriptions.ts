import type { Database } from '../db/client'
import { subscriptions } from '../db/schema'

export async function subscribe(db: Database, email: string) {
  await db.insert(subscriptions).values({ email }).onConflictDoNothing({ target: subscriptions.email })
}
