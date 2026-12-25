import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { profiles, stores, products, inventory, carts, cartItems, orders, subscriptions } from '../src/server/db/schema'
import { developmentSeller, developmentStore, developmentProducts } from '../src/server/db/seed-data'

test('generated migration is repeatable and enforces commerce integrity in PostgreSQL', async () => {
  const client = new PGlite()
  const db = drizzle(client)
  try {
    await migrate(db, { migrationsFolder: './drizzle' })
    await migrate(db, { migrationsFolder: './drizzle' })
    await db.insert(profiles).values(developmentSeller)
    await db.insert(stores).values(developmentStore)
    await db.insert(products).values(developmentProducts)
    const [item] = await db.insert(inventory).values({ productId: developmentProducts[0].id, onHand: 2, reserved: 1 }).returning()
    await assert.rejects(db.update(inventory).set({ reserved: 3 }))
    await assert.rejects(db.update(inventory).set({ onHand: -1 }))
    await assert.rejects(db.insert(products).values({ ...developmentProducts[0], id: crypto.randomUUID(), priceMinor: -1 }))
    await assert.rejects(db.insert(stores).values({ ...developmentStore, id: crypto.randomUUID() }))
    const otherSeller = { id: crypto.randomUUID(), displayName: 'Other seller' }
    await db.insert(profiles).values(otherSeller)
    const otherStore = { ...developmentStore, id: crypto.randomUUID(), ownerId: otherSeller.id, handle: 'other-store' }
    await db.insert(stores).values(otherStore)
    const [cart] = await db.insert(carts).values({ buyerId: otherSeller.id, storeId: otherStore.id }).returning()
    await assert.rejects(db.insert(cartItems).values({ cartId: cart.id, variantId: item.variantId, storeId: otherStore.id, productId: developmentProducts[0].id, quantity: 1 }))
    const order = { reference: 'TEST-1', buyerId: otherSeller.id, storeId: developmentStore.id, idempotencyKey: 'test-key', subtotalMinor: 100, shippingMinor: 10, totalMinor: 110, deliveryAddressEncrypted: 'test-fixture-only' }
    await db.insert(orders).values(order)
    await assert.rejects(db.insert(orders).values({ ...order, reference: 'TEST-2' }))
    await assert.rejects(db.insert(orders).values({ ...order, reference: 'TEST-3', idempotencyKey: 'new', totalMinor: 1 }))
    await db.insert(subscriptions).values({ email: 'test@example.com' }).onConflictDoNothing()
    await db.insert(subscriptions).values({ email: 'test@example.com' }).onConflictDoNothing()
    assert.equal((await db.select().from(subscriptions)).length, 1)
  } finally { await client.close() }
})

test('migration guard accepts only intact applied prefixes and detects pending releases', async () => {
  const { localHistory, checkHistory } = await import('../scripts/migration-history')
  const history = localHistory().map(m => ({ created_at: String(m.folderMillis), hash: m.hash }))
  assert.doesNotThrow(() => checkHistory(history, true))
  assert.doesNotThrow(() => checkHistory(history.slice(0, 1)))
  assert.throws(() => checkHistory(history.slice(0, 1), true), /pending/)
  assert.throws(() => checkHistory(history.slice(1)), /mismatch/)
  assert.throws(() => checkHistory([...history, history[0]]), /mismatch/)
  assert.throws(() => checkHistory([{ ...history[0], hash: 'edited' }]), /mismatch/)
})
