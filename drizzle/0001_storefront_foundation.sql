-- The prototype never issued payments. Refuse to invent payment methods for unknown historical attempts.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM payment_attempts) THEN
    RAISE EXCEPTION 'Existing payment attempts need an explicit method and seller backfill';
  END IF;
END $$;--> statement-breakpoint
CREATE TABLE "content" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_key" text NOT NULL,
	"media_type" text NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_id_store_id_unique" UNIQUE("id","store_id"),
	CONSTRAINT "content_store_id_source_source_key_unique" UNIQUE("store_id","source","source_key"),
	CONSTRAINT "content_source" CHECK (length(trim("content"."source_key")) > 0 and "content"."source" in ('tiktok', 'upload')),
	CONSTRAINT "content_type" CHECK ("content"."media_type" in ('video', 'image')),
	CONSTRAINT "content_status" CHECK ("content"."status" in ('draft', 'published', 'unavailable', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "content_products" (
	"store_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	CONSTRAINT "content_products_content_id_product_id_pk" PRIMARY KEY("content_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "delivery_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"name" text NOT NULL,
	"fee_minor" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_zones_store_id_name_unique" UNIQUE("store_id","name"),
	CONSTRAINT "delivery_zones_id_store_id_unique" UNIQUE("id","store_id"),
	CONSTRAINT "zone_fee" CHECK ("delivery_zones"."fee_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_access_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "order_access_tokens_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "tracking_validity" CHECK ("order_access_tokens"."expires_at" > "order_access_tokens"."created_at" and length(trim("order_access_tokens"."token_hash")) > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_destinations" DROP CONSTRAINT "payment_destinations_store_id_unique";--> statement-breakpoint
ALTER TABLE "fulfillment_events" DROP CONSTRAINT "fulfillment_event_status";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "order_payment_status";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "order_fulfillment_status";--> statement-breakpoint
ALTER TABLE "payment_attempts" DROP CONSTRAINT "payment_status";--> statement-breakpoint
ALTER TABLE "cart_items" DROP CONSTRAINT "cart_items_cart_id_product_id_pk";--> statement-breakpoint
ALTER TABLE "carts" ALTER COLUMN "buyer_id" DROP NOT NULL;--> statement-breakpoint
-- Keep old stock and provision zero stock for any old lines without inventory.
INSERT INTO inventory(product_id)
SELECT id FROM products ON CONFLICT (product_id) DO NOTHING;--> statement-breakpoint
ALTER TABLE inventory DROP CONSTRAINT inventory_pkey;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "buyer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "variant_id" uuid;--> statement-breakpoint
ALTER TABLE "carts" ADD COLUMN "guest_token_hash" text;--> statement-breakpoint
ALTER TABLE "carts" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inventory" ADD COLUMN "variant_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory" ADD COLUMN "options" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "variant_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "variant_options" jsonb;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "guest_contact_encrypted" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_zone_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "store_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "destination_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "method" text NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "submitted_reference" text;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "logo_key" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "cover_key" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "whatsapp" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "social_links" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
UPDATE cart_items c SET variant_id = i.variant_id FROM inventory i WHERE i.product_id = c.product_id;--> statement-breakpoint
UPDATE order_items o SET variant_id = i.variant_id, variant_options = i.options FROM inventory i WHERE i.product_id = o.product_id;--> statement-breakpoint
ALTER TABLE cart_items ALTER COLUMN variant_id SET NOT NULL;--> statement-breakpoint
ALTER TABLE order_items ALTER COLUMN variant_id SET NOT NULL, ALTER COLUMN variant_options SET NOT NULL;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_guest_token_hash_unique" UNIQUE("guest_token_hash");--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_product_id_options_unique" UNIQUE("product_id","options");--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_variant_id_product_id_unique" UNIQUE("variant_id","product_id");--> statement-breakpoint
ALTER TABLE "payment_destinations" ADD CONSTRAINT "payment_destinations_store_id_kind_unique" UNIQUE("store_id","kind");--> statement-breakpoint
ALTER TABLE "payment_destinations" ADD CONSTRAINT "payment_destinations_id_store_id_unique" UNIQUE("id","store_id");--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_id_owner_id_unique" UNIQUE("id","owner_id");--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_variant_id_pk" PRIMARY KEY("cart_id","variant_id");--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "content_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_products" ADD CONSTRAINT "content_products_content_id_store_id_content_id_store_id_fk" FOREIGN KEY ("content_id","store_id") REFERENCES "public"."content"("id","store_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_products" ADD CONSTRAINT "content_products_product_id_store_id_products_id_store_id_fk" FOREIGN KEY ("product_id","store_id") REFERENCES "public"."products"("id","store_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_access_tokens" ADD CONSTRAINT "order_access_tokens_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "content_product_idx" ON "content_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "tracking_order_idx" ON "order_access_tokens" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_variant_id_product_id_inventory_variant_id_product_id_fk" FOREIGN KEY ("variant_id","product_id") REFERENCES "public"."inventory"("variant_id","product_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_product_id_inventory_variant_id_product_id_fk" FOREIGN KEY ("variant_id","product_id") REFERENCES "public"."inventory"("variant_id","product_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivery_zone_id_store_id_delivery_zones_id_store_id_fk" FOREIGN KEY ("delivery_zone_id","store_id") REFERENCES "public"."delivery_zones"("id","store_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_verified_by_profiles_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_store_id_orders_id_store_id_fk" FOREIGN KEY ("order_id","store_id") REFERENCES "public"."orders"("id","store_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_destination_id_store_id_payment_destinations_id_store_id_fk" FOREIGN KEY ("destination_id","store_id") REFERENCES "public"."payment_destinations"("id","store_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_store_id_verified_by_stores_id_owner_id_fk" FOREIGN KEY ("store_id","verified_by") REFERENCES "public"."stores"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "guest_order_retry" ON "orders" USING btree ("store_id","idempotency_key") WHERE "orders"."buyer_id" is null;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "cart_identity" CHECK (num_nonnulls("carts"."buyer_id", "carts"."guest_token_hash") = 1 and
    ("carts"."guest_token_hash" is null or (length(trim("carts"."guest_token_hash")) > 0 and "carts"."expires_at" is not null and "carts"."expires_at" > "carts"."created_at")));--> statement-breakpoint
ALTER TABLE "fulfillment_events" ADD CONSTRAINT "fulfillment_event_status" CHECK ("fulfillment_events"."status" in ('confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled'));--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "variant_options" CHECK (jsonb_typeof("inventory"."options") = 'object');--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_contact" CHECK ("orders"."buyer_id" is not null or coalesce(length(trim("orders"."guest_contact_encrypted")), 0) > 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_completion" CHECK (("orders"."fulfillment_status" = 'completed') = ("orders"."completed_at" is not null));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_payment_status" CHECK ("orders"."payment_status" in ('pending', 'awaiting_customer', 'awaiting_verification', 'paid', 'failed', 'cancelled', 'expired', 'refund_pending', 'refunded'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_fulfillment_status" CHECK ("orders"."fulfillment_status" in ('unfulfilled', 'confirmed', 'processing', 'shipped', 'delivered', 'completed', 'cancelled'));--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_method" CHECK ("payment_attempts"."method" in ('stk_push', 'send_money'));--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_verification" CHECK ("payment_attempts"."status" <> 'succeeded' or
    ("payment_attempts"."confirmed_at" is not null and "payment_attempts"."destination_id" is not null and coalesce(length(trim("payment_attempts"."provider_reference")), 0) > 0
    and ("payment_attempts"."method" <> 'send_money' or ("payment_attempts"."verified_by" is not null and coalesce(length(trim("payment_attempts"."submitted_reference")), 0) > 0))));--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_status" CHECK ("payment_attempts"."status" in ('pending', 'awaiting_customer', 'awaiting_verification', 'succeeded', 'failed', 'cancelled', 'expired', 'refund_pending', 'refunded'));--> statement-breakpoint
-- Reopening an order must not revive its old links.
CREATE FUNCTION revoke_closed_order_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE order_access_tokens SET revoked_at = now() WHERE order_id = NEW.id AND revoked_at IS NULL;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER close_order_links AFTER UPDATE OF fulfillment_status ON orders
FOR EACH ROW WHEN (NEW.fulfillment_status IN ('completed', 'cancelled'))
EXECUTE FUNCTION revoke_closed_order_links();
