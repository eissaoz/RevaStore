import { sql } from 'drizzle-orm'
import { pgTable, uniqueIndex, boolean, jsonb, uuid, text, integer, timestamp, unique, check, index, primaryKey, foreignKey } from 'drizzle-orm/pg-core'

const id = () => uuid('id').defaultRandom().primaryKey()
const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()

// Application profiles are separate from the identity provider's managed schema.
// Stage 2 will populate authSubject from a verified identity, never client input.
export const profiles = pgTable('profiles', {
  sellerTermsVersion: text('seller_terms_version'),
  sellerAcceptedAt: timestamp('seller_accepted_at', { withTimezone: true }),
  id: id(), authSubject: text('auth_subject').unique(), displayName: text('display_name').notNull(),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [check('seller_acceptance', sql`(${t.sellerTermsVersion} is null and ${t.sellerAcceptedAt} is null)
  or (${t.sellerTermsVersion} is not null and ${t.sellerAcceptedAt} is not null and ${t.authSubject} is not null)`)])

export const socialConnections = pgTable('social_connections', {
  id: id(), profileId: uuid('profile_id').notNull().references(() => profiles.id),
  provider: text('provider').notNull(), providerAccountId: text('provider_account_id').notNull(),
  handle: text('handle').notNull(), status: text('status').notNull().default('connected'),
  // Only encrypted tokens may be written here by the later OAuth service.
  credentialsEncrypted: text('credentials_encrypted'), expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.provider, t.providerAccountId), unique().on(t.profileId, t.provider),
  check('social_status', sql`${t.status} in ('connected', 'expired', 'disconnected')`)])

export const stores = pgTable('stores', {
  id: id(), ownerId: uuid('owner_id').notNull().unique().references(() => profiles.id),
  handle: text('handle').notNull().unique(), name: text('name').notNull(), bio: text('bio').notNull().default(''),
  logoKey: text('logo_key'), coverKey: text('cover_key'), whatsapp: text('whatsapp'),
  socialLinks: jsonb('social_links').$type<Record<string, string>>().notNull().default({}),
  status: text('status').notNull().default('draft'), currency: text('currency').notNull().default('KES'),
  shippingMinor: integer('shipping_minor').notNull().default(0), createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.id, t.ownerId), check('store_handle', sql`${t.handle} ~ '^[a-z0-9][a-z0-9_-]{2,39}$'`),
  check('store_status', sql`${t.status} in ('draft', 'published', 'suspended')`),
  check('store_currency', sql`${t.currency} = 'KES'`), check('store_shipping', sql`${t.shippingMinor} >= 0`)])

export const products = pgTable('products', {
  id: id(), storeId: uuid('store_id').notNull().references(() => stores.id), name: text('name').notNull(),
  description: text('description').notNull().default(''), category: text('category').notNull(),
  featured: boolean('featured').notNull().default(false),
  priceMinor: integer('price_minor').notNull(), currency: text('currency').notNull().default('KES'),
  status: text('status').notNull().default('draft'), createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.id, t.storeId), index('products_store_idx').on(t.storeId),
  check('product_price', sql`${t.priceMinor} >= 0`), check('product_currency', sql`${t.currency} = 'KES'`),
  check('product_status', sql`${t.status} in ('draft', 'published', 'archived')`)])

export const productImages = pgTable('product_images', {
  id: id(), productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  objectKey: text('object_key').notNull(), alt: text('alt').notNull().default(''), position: integer('position').notNull().default(0),
}, (t) => [unique().on(t.productId, t.position), check('image_position', sql`${t.position} >= 0`)])

export const content = pgTable('content', {
  id: id(), storeId: uuid('store_id').notNull().references(() => stores.id),
  source: text('source').notNull(), sourceKey: text('source_key').notNull(),
  mediaType: text('media_type').notNull(), featured: boolean('featured').notNull().default(false),
  status: text('status').notNull().default('draft'), createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [
  unique().on(t.id, t.storeId), unique().on(t.storeId, t.source, t.sourceKey),
  check('content_source', sql`length(trim(${t.sourceKey})) > 0 and ${t.source} in ('tiktok', 'upload')`),
  check('content_type', sql`${t.mediaType} in ('video', 'image')`),
  check('content_status', sql`${t.status} in ('draft', 'published', 'unavailable', 'archived')`),
])

export const contentProducts = pgTable('content_products', {
  storeId: uuid('store_id').notNull(), contentId: uuid('content_id').notNull(), productId: uuid('product_id').notNull(),
}, (t) => [
  primaryKey({ columns: [t.contentId, t.productId] }), index('content_product_idx').on(t.productId),
  foreignKey({ columns: [t.contentId, t.storeId], foreignColumns: [content.id, content.storeId] }).onDelete('cascade'),
  foreignKey({ columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }).onDelete('cascade'),
])

export const deliveryZones = pgTable('delivery_zones', {
  id: id(), storeId: uuid('store_id').notNull().references(() => stores.id),
  name: text('name').notNull(), feeMinor: integer('fee_minor').notNull(),
  active: boolean('active').notNull().default(true), updatedAt: updatedAt(),
}, (t) => [
  unique().on(t.storeId, t.name), unique().on(t.id, t.storeId),
  check('zone_fee', sql`${t.feeMinor} >= 0`),
])

// Each inventory row is a sellable variant. Simple products use one empty option map.
export const inventory = pgTable('inventory', {
  variantId: uuid('variant_id').defaultRandom().primaryKey(),
  options: jsonb('options').$type<Record<string, string>>().notNull().default({}),
  active: boolean('active').notNull().default(true),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  onHand: integer('on_hand').notNull().default(0), reserved: integer('reserved').notNull().default(0), updatedAt: updatedAt(),
}, (t) => [unique().on(t.productId, t.options), unique().on(t.variantId, t.productId),
  check('variant_options', sql`jsonb_typeof(${t.options}) = 'object'`),
  check('inventory_available', sql`${t.onHand} >= 0 and ${t.reserved} >= 0 and ${t.reserved} <= ${t.onHand}`)])

export const paymentDestinations = pgTable('payment_destinations', {
  id: id(), storeId: uuid('store_id').notNull().references(() => stores.id),
  kind: text('kind').notNull(), destinationEncrypted: text('destination_encrypted').notNull(),
  readiness: text('readiness').notNull().default('unconfigured'), providerAccountId: text('provider_account_id'),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.storeId, t.kind), unique().on(t.id, t.storeId), check('destination_kind', sql`${t.kind} in ('personal_mpesa', 'till', 'paybill')`),
  check('destination_readiness', sql`${t.readiness} in ('unconfigured', 'pending', 'ready', 'disabled')`)])

export const carts = pgTable('carts', {
  id: id(), guestTokenHash: text('guest_token_hash').unique(), expiresAt: timestamp('expires_at', { withTimezone: true }),
  buyerId: uuid('buyer_id').unique().references(() => profiles.id),
  storeId: uuid('store_id').notNull().references(() => stores.id), createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.id, t.storeId),
  check('cart_identity', sql`num_nonnulls(${t.buyerId}, ${t.guestTokenHash}) = 1 and
    (${t.guestTokenHash} is null or (length(trim(${t.guestTokenHash})) > 0 and ${t.expiresAt} is not null and ${t.expiresAt} > ${t.createdAt}))`)])

export const cartItems = pgTable('cart_items', {
  cartId: uuid('cart_id').notNull(), storeId: uuid('store_id').notNull(), productId: uuid('product_id').notNull(),
  variantId: uuid('variant_id').notNull(), quantity: integer('quantity').notNull(),
}, (t) => [primaryKey({ columns: [t.cartId, t.variantId] }), check('cart_quantity', sql`${t.quantity} > 0`),
  foreignKey({ columns: [t.variantId, t.productId], foreignColumns: [inventory.variantId, inventory.productId] }),
  foreignKey({ columns: [t.cartId, t.storeId], foreignColumns: [carts.id, carts.storeId] }).onDelete('cascade'),
  foreignKey({ columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] })])

export const orders = pgTable('orders', {
  id: id(), reference: text('reference').notNull().unique(),
  guestContactEncrypted: text('guest_contact_encrypted'), deliveryZoneId: uuid('delivery_zone_id'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  buyerId: uuid('buyer_id').references(() => profiles.id), storeId: uuid('store_id').notNull().references(() => stores.id),
  idempotencyKey: text('idempotency_key').notNull(), currency: text('currency').notNull().default('KES'),
  subtotalMinor: integer('subtotal_minor').notNull(), shippingMinor: integer('shipping_minor').notNull(), totalMinor: integer('total_minor').notNull(),
  paymentStatus: text('payment_status').notNull().default('pending'), fulfillmentStatus: text('fulfillment_status').notNull().default('unfulfilled'),
  deliveryAddressEncrypted: text('delivery_address_encrypted').notNull(),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.buyerId, t.idempotencyKey), unique().on(t.id, t.storeId),
  uniqueIndex('guest_order_retry').on(t.storeId, t.idempotencyKey).where(sql`${t.buyerId} is null`),
  foreignKey({ columns: [t.deliveryZoneId, t.storeId], foreignColumns: [deliveryZones.id, deliveryZones.storeId] }),
  check('order_contact', sql`${t.buyerId} is not null or coalesce(length(trim(${t.guestContactEncrypted})), 0) > 0`),
  check('order_completion', sql`(${t.fulfillmentStatus} = 'completed') = (${t.completedAt} is not null)`),
  index('orders_buyer_idx').on(t.buyerId), index('orders_store_idx').on(t.storeId),
  check('order_currency', sql`${t.currency} = 'KES'`),
  check('order_totals', sql`${t.subtotalMinor} >= 0 and ${t.shippingMinor} >= 0 and ${t.totalMinor} = ${t.subtotalMinor} + ${t.shippingMinor}`),
  check('order_payment_status', sql`${t.paymentStatus} in ('pending', 'awaiting_customer', 'awaiting_verification', 'paid', 'failed', 'cancelled', 'expired', 'refund_pending', 'refunded')`),
  check('order_fulfillment_status', sql`${t.fulfillmentStatus} in ('unfulfilled', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled')`)])

export const orderItems = pgTable('order_items', {
  id: id(), orderId: uuid('order_id').notNull(), storeId: uuid('store_id').notNull(), productId: uuid('product_id').notNull(),
  variantId: uuid('variant_id').notNull(), variantOptions: jsonb('variant_options').$type<Record<string, string>>().notNull(),
  productName: text('product_name').notNull(), unitPriceMinor: integer('unit_price_minor').notNull(), quantity: integer('quantity').notNull(),
}, (t) => [check('order_item_amounts', sql`${t.unitPriceMinor} >= 0 and ${t.quantity} > 0`),
  foreignKey({ columns: [t.variantId, t.productId], foreignColumns: [inventory.variantId, inventory.productId] }),
  foreignKey({ columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  foreignKey({ columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] })])

export const orderAccessTokens = pgTable('order_access_tokens', {
  id: id(), orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(), createdAt: createdAt(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [index('tracking_order_idx').on(t.orderId),
  check('tracking_validity', sql`${t.expiresAt} > ${t.createdAt} and length(trim(${t.tokenHash})) > 0`)])

export const paymentAttempts = pgTable('payment_attempts', {
  id: id(), orderId: uuid('order_id').notNull().references(() => orders.id), provider: text('provider').notNull(),
  storeId: uuid('store_id').notNull(), destinationId: uuid('destination_id'),
  method: text('method').notNull(), submittedReference: text('submitted_reference'),
  verifiedBy: uuid('verified_by').references(() => profiles.id),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  mode: text('mode').notNull().default('sandbox'), providerReference: text('provider_reference'),
  idempotencyKey: text('idempotency_key').notNull().unique(), amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull().default('KES'), status: text('status').notNull().default('pending'),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [unique().on(t.provider, t.providerReference), index('payment_order_idx').on(t.orderId),
  foreignKey({ columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  foreignKey({ columns: [t.destinationId, t.storeId], foreignColumns: [paymentDestinations.id, paymentDestinations.storeId] }),
  foreignKey({ columns: [t.storeId, t.verifiedBy], foreignColumns: [stores.id, stores.ownerId] }),
  check('payment_method', sql`${t.method} in ('stk_push', 'send_money')`),
  check('payment_verification', sql`${t.status} <> 'succeeded' or
    (${t.confirmedAt} is not null and ${t.destinationId} is not null and coalesce(length(trim(${t.providerReference})), 0) > 0
    and (${t.method} <> 'send_money' or (${t.verifiedBy} is not null and coalesce(length(trim(${t.submittedReference})), 0) > 0)))`),
  check('payment_amount', sql`${t.amountMinor} >= 0`), check('payment_currency', sql`${t.currency} = 'KES'`),
  check('payment_mode', sql`${t.mode} in ('sandbox', 'live')`),
  check('payment_status', sql`${t.status} in ('pending', 'awaiting_customer', 'awaiting_verification', 'succeeded', 'failed', 'cancelled', 'expired', 'refund_pending', 'refunded')`)])

export const follows = pgTable('follows', {
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }), createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.profileId, t.storeId] })])

export const fulfillmentEvents = pgTable('fulfillment_events', {
  id: id(), orderId: uuid('order_id').notNull().references(() => orders.id),
  actorId: uuid('actor_id').notNull().references(() => profiles.id), status: text('status').notNull(),
  note: text('note').notNull().default(''), createdAt: createdAt(),
}, (t) => [index('fulfillment_order_idx').on(t.orderId),
  check('fulfillment_event_status', sql`${t.status} in ('confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled')`)])

export const subscriptions = pgTable('subscriptions', {
  id: id(), email: text('email').notNull().unique(), createdAt: createdAt(),
})
