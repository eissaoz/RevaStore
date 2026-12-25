ALTER TABLE "profiles" ADD COLUMN "seller_terms_version" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "seller_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "seller_acceptance" CHECK (("profiles"."seller_terms_version" is null and "profiles"."seller_accepted_at" is null)
  or ("profiles"."seller_terms_version" is not null and "profiles"."seller_accepted_at" is not null and "profiles"."auth_subject" is not null));