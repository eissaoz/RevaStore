import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { eq } from 'drizzle-orm'
import { profiles, stores, products, inventory, carts, cartItems, orders, orderItems, content,
  contentProducts, deliveryZones, orderAccessTokens, paymentAttempts, paymentDestinations } from '../src/server/db/schema'
import { activeTrackingLink } from '../src/server/db/tracking'
import { developmentSeller, developmentStore, developmentProducts } from '../src/server/db/seed-data'

const storeId = developmentStore.id
const [hoodie, tote] = developmentProducts
const productId = hoodie.id
const contact = 'synthetic-ciphertext'
const order = { reference: 'R1', storeId, idempotencyKey: 'request-1', subtotalMinor: 100, shippingMinor: 10,
  totalMinor: 110, deliveryAddressEncrypted: contact }

test('upgrade preserves existing stock, cart quantities and historical order prices', async () => {
  const client = new PGlite()
  const db = drizzle(client)
  try {
    await client.exec(await readFile('drizzle/0000_boring_mesmero.sql', 'utf8'))
    await client.exec(`
      INSERT INTO profiles(id,display_name) VALUES ('${developmentSeller.id}', 'Seller');
      INSERT INTO stores(id,owner_id,handle,name) VALUES ('${storeId}','${developmentSeller.id}','sample','Sample');
      INSERT INTO products(id,store_id,name,category,price_minor) VALUES ('${productId}','${storeId}','New','Test',300);
      INSERT INTO inventory(product_id,on_hand,reserved) VALUES ('${productId}',7,2);
      INSERT INTO carts(buyer_id,store_id) SELECT owner_id,id FROM stores;
      INSERT INTO cart_items SELECT id,store_id,'${productId}',2 FROM carts;
      INSERT INTO orders(reference,buyer_id,store_id,idempotency_key,subtotal_minor,shipping_minor,total_minor,delivery_address_encrypted)
        SELECT 'ref',owner_id,id,'retry',100,0,100,'fixture' FROM stores;
      INSERT INTO order_items(order_id,store_id,product_id,product_name,unit_price_minor,quantity)
        SELECT id,store_id,'${productId}','Old',100,1 FROM orders;
    `)
    await client.exec(await readFile('drizzle/0001_storefront_foundation.sql', 'utf8'))
    const [stock] = await db.select().from(inventory)
    const [line] = await db.select().from(cartItems)
    const [sale] = await db.select().from(orderItems)
    assert.deepEqual([stock.onHand, stock.reserved, line.quantity, sale.unitPriceMinor, sale.productName], [7,2,2,100,'Old'])
    assert.equal(line.variantId, stock.variantId)
    assert.equal(sale.variantId, stock.variantId)
    assert.deepEqual(sale.variantOptions, {})
  } finally { await client.close() }
})

test('storefront database contracts', async (t) => {
  const client = new PGlite()
  const db = drizzle(client)
  try {
    await migrate(db, { migrationsFolder: './drizzle' })
    const other = crypto.randomUUID()
    const owner = crypto.randomUUID()
    await db.insert(profiles).values([developmentSeller, { id: owner, displayName: 'Other' }])
    await db.insert(stores).values([developmentStore, { ...developmentStore, id: other, ownerId: owner, handle: 'other' }])
    await db.insert(products).values(developmentProducts)

    await t.test('content links work in both directions and cannot cross stores', async () => {
      const video = { storeId, source: 'tiktok', mediaType: 'video' }
      const [a,b,c] = await db.insert(content).values([
        { ...video, sourceKey: 'a' }, { ...video, sourceKey: 'b' }, { ...video, storeId: other, sourceKey: 'c' },
      ]).returning()
      await db.insert(contentProducts).values([
        { storeId, contentId: a.id, productId }, { storeId, contentId: a.id, productId: tote.id },
        { storeId, contentId: b.id, productId },
      ])
      await assert.rejects(db.insert(contentProducts).values({ storeId, contentId: c.id, productId }))
    })

    const expiresAt = new Date(Date.now() + 3600000)
    await t.test('guest cart uses distinct variants and rejects missing or ambiguous ownership', async () => {
      const guest = { storeId, guestTokenHash: 'guest', expiresAt }
      await assert.rejects(db.insert(carts).values({ storeId }))
      await assert.rejects(db.insert(carts).values({ ...guest, buyerId: owner }))
      const [cart] = await db.insert(carts).values(guest).returning()
      const variants = await db.insert(inventory).values(['red','blue'].map(colour => ({
        productId, options: { size: 'M', colour }, onHand: 2,
      }))).returning()
      await assert.rejects(db.insert(inventory).values({ productId, options: { colour: 'red', size: 'M' } }))
      const lines = variants.map(({ variantId }) => ({ variantId, productId, storeId, cartId: cart.id, quantity: 1 }))
      await assert.rejects(db.insert(cartItems).values({ ...lines[0], productId: tote.id }))
      await db.insert(cartItems).values(lines)
      assert.equal((await db.select().from(cartItems)).length, 2)
    })

    const guestOrder = { ...order, guestContactEncrypted: contact }
    const [sale] = await db.insert(orders).values(guestOrder).returning()
    const orderId = sale.id
    await t.test('guest retries are unique and delivery zones belong to sellers', async () => {
      const retry = { ...guestOrder, reference: 'R2' }
      await assert.rejects(db.insert(orders).values(retry))
      await assert.rejects(db.insert(orders).values({ ...retry, guestContactEncrypted: null, idempotencyKey: 'new' }))
      const [zone] = await db.insert(deliveryZones).values({ storeId: other, name: 'CBD', feeMinor: 100 }).returning()
      await assert.rejects(db.update(orders).set({ deliveryZoneId: zone.id }))
    })

    await t.test('manual payment requires confirmation by the correct seller', async () => {
      const [destination] = await db.insert(paymentDestinations).values({ storeId, kind: 'personal_mpesa', destinationEncrypted: contact }).returning()
      const payment = { storeId, orderId, destinationId: destination.id, provider: 'mpesa', method: 'send_money',
        amountMinor: 110, idempotencyKey: 'p1', submittedReference: 'test', status: 'awaiting_verification' }
      await db.insert(paymentAttempts).values(payment)
      await assert.rejects(db.update(paymentAttempts).set({ status: 'succeeded' }))
      const verified = { status: 'succeeded', confirmedAt: new Date(), providerReference: 'test' }
      await assert.rejects(db.update(paymentAttempts).set({ ...verified, verifiedBy: owner }))
      await db.update(paymentAttempts).set({ ...verified, verifiedBy: developmentSeller.id })
    })

    await t.test('tracking rejects expired, revoked and unknown links and permanently retires links on completion', async () => {
      await db.insert(orderAccessTokens).values([
        { orderId, tokenHash: 'active', expiresAt },
        { orderId, tokenHash: 'lost', expiresAt, revokedAt: new Date() },
        { orderId, tokenHash: 'old', createdAt: new Date(0), expiresAt: new Date(1000) },
      ])
      const lookup = (hash: string) => db.select({ id: orders.id }).from(orders)
        .innerJoin(orderAccessTokens, activeTrackingLink(hash))
      for (const key of ['old','lost','unknown']) assert.deepEqual(await lookup(key), [])
      await db.update(orders).set({ fulfillmentStatus: 'delivered' }).where(eq(orders.id, orderId))
      assert.deepEqual(await lookup('active'), [{ id: orderId }])
      await assert.rejects(db.update(orders).set({ fulfillmentStatus: 'completed' }))
      await db.update(orders).set({ fulfillmentStatus: 'completed', completedAt: new Date() })
      assert.deepEqual(await lookup('active'), [])
      await db.update(orders).set({ fulfillmentStatus: 'delivered', completedAt: null })
      assert.deepEqual(await lookup('active'), [])
    })
  } finally { await client.close() }
})
