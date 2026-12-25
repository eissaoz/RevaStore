# Stage 1: backend foundation

Stage 1 adds database infrastructure and reusable server/client primitives. The
catalogue, onboarding, cart and orders in the UI remain prototypes. Do
not mistake the schema for implemented authentication, checkout, or fulfillment.

## Architecture

React calls same-origin `/api/*` routes in the existing Hono Cloudflare Worker.
Only the Worker and Node maintenance scripts access Neon. Drizzle's schema is
in `src/server/db/schema.ts`; checked-in SQL and snapshots are under `drizzle/`.
Zod request/response contracts live in `src/shared/api.ts`.

Server responsibilities are split into routes, services, database access,
validation, and authorization middleware. `requirePrincipal` fails closed until
shared session middleware is implemented. Registration checks the session directly. No current endpoint accepts client-supplied
identity as authorization. `assertOwner` is for checking a loaded resource owner,
not a replacement for looking up ownership in the database.

The React `apiRequest` helper validates responses and normalizes network/server
errors. `useApiResource` handles loading, failure, cancellation and retry;
`AsyncContent` renders accessible loading/error/empty states. These are ready for
later pages; the existing prototype screens have not been switched to live data.

## Local configuration

Use Node 24 and npm. `package-lock.json` is the authoritative dependency lockfile.

```sh
npm ci
# For a fresh checkout, copy examples and supply DEVELOPMENT credentials:
cp .env.example .env.local
cp .dev.vars.example .dev.vars
npm run db:migrate
npm run db:verify
npm run db:seed
npm run dev
```

Do not overwrite existing environment files. `.env.local` is read by database
scripts; `.dev.vars` is read by Cloudflare locally. Both are ignored by Git.
Never prefix a database URL or token with `VITE_`: that exposes it to the browser.
CI tests require neither credentials nor a remote database.

The provisioned Neon project is `revastore` (`odd-boat-74166156`), in AWS Frankfurt.
`development` (`br-dry-violet-bh5vrgg0`) is the only branch migrated/seeded during
Stage 1. `main` (`br-rapid-feather-bh1813le`) is reserved for production and is
left empty. Both are isolated branches, with minimal 0.25 CU compute defaults.
The development direct endpoint is
`ep-fancy-wave-bhtmn901.c-10.eu-central-1.aws.neon.tech`.

`DATABASE_URL` is pooled and used by the Worker. `DATABASE_URL_UNPOOLED` is the
direct endpoint used for maintenance. `DEV_DATABASE_HOST` must match the direct
development endpoint; seeding additionally requires `APP_ENV=development` and
`NEON_BRANCH=development`. Fixtures create a draft store and two draft KES products,
without auth identities, social credentials, orders, or payment destinations.
Repeated seeds do not overwrite records or replenish stock.

## Schema and migrations

The original 15-table baseline is retained. Migration `0001_storefront_foundation`
brings the total to 19. Apply both through the migrator. The upgrade refuses to
guess historical payment methods if the original payment_attempts table is
populated. Inspect and plan a backfill before migrating such an environment.

- Seller profiles remain distinct from provider accounts. Stage 2 must derive
  authSubject from a verified session, enforce ownership and keep drafts private.
  Store handles and owners are unique. Branding uses object keys, public social
  links and an optional WhatsApp contact. Validate URLs and uploads before use.
- Content uses a source identifier (TikTok ID or upload object key), media type,
  featured flag and publication state. content_products links multiple products
  to multiple media items within a store. Unavailable content can be hidden
  without removing the products. No external content is fetched by Stage 1.
- Each inventory row is a variant, unique by product and JSON option map. Use
  normalized keys and values, e.g. {"size":"M","colour":"black"}. Simple
  products use {}. Existing counts and reservations carry over. Never sell both
  an old generic stock row and variants representing the same units. Allocate
  stock explicitly and deactivate the generic row. The database enforces
  0 <= reserved <= on_hand. Checkout still needs atomic reservations and releases.
  Cart lines identify variants. Order lines preserve options, names and prices.
- Carts support an expiring guest token hash or an existing profile. Guest orders
  need encrypted contact details and an encrypted delivery address. No buyer
  registration is required. Generate a unique checkout key per guest attempt,
  reuse it on retries and verify cart ownership before returning any result.
  Guest retry uniqueness is scoped to the store. A key is never authorization.
- Use activeTrackingLink in src/server/db/tracking.ts for lookup by token digest.
  Never use an order reference alone. Expiration and revocation are checked at
  read time. The SQL trigger permanently revokes existing links on completion or
  cancellation. Delivery alone leaves access open. The maximum lifetime, closure
  policy, issuance, recovery, customer notifications and public routes remain
  checkout work. No automatic 48-hour rule has been set.
- Money uses KES minor units (KES 100 = 10,000). Delivery zones belong to one
  seller and orders snapshot the fee. Do not infer free delivery from the legacy
  shipping default. Confirm an unmatched destination before taking payment.
- One destination per store and kind is supported. Payment attempts distinguish
  stk_push from send_money. A successful attempt requires a destination,
  confirmation time and verified reference. Send Money also requires a submitted
  reference and the owning seller as verifier. Payment services must authenticate
  the actor, check destination readiness and method, reconcile amounts, validate
  provider responses and update order payment state transactionally. Fulfilment
  is separate. The schema cannot establish that funds actually arrived.
- Encryption and key management must be implemented before writing sensitive
  data. No real credentials, orders or contacts are seeded. Services must set
  updated_at on changes. Notification delivery, administrative tools, automated
  settlement, external integrations and marketplace discovery remain outside
  the Stage 1 foundation.

```sh
# After editing the schema:
npm run db:generate
npm run db:check
npm test
npm run db:migrate
```

Review generated SQL before applying it. Migrations use a direct WebSocket
connection and run transactionally through Drizzle. Run one migration job at a
time, never from a request handler. Add migrations; do not rewrite already-applied
SQL or use schema push on shared environments. Rehearse changes on an isolated
branch before production. Use additive migrations for later stages and roll back
application changes separately from schema changes; destructive database recovery
requires a reviewed restore plan.

## Current API

| Endpoint | Behavior |
| --- | --- |
| `GET /api/health` | Liveness, `{ "ok": true }`; no database dependency |
| `GET /api/ready` | Checks database access, subscriptions and upgraded variant and tracking columns; 503 when unavailable |
| `POST /api/subscribe` | JSON `{ "email": "..." }`; validates, normalizes and persists idempotently |
| Unknown `/api/*` | JSON 404, never the SPA HTML |

All API responses disable caching and include `X-Request-Id`. Errors have shape
`{ "error": { "code": "...", "message": "...", "requestId": "..." } }`.
Requests have a 16 KiB body limit. Internal exceptions are redacted; logs include
request ID/status, never credentials, SQL values, bodies or personal data.
The subscription failure response changed from a string error to this structured
format; there are no existing frontend callers to migrate.

## Validation and deployment boundary

```sh
npm run check
```

With `npm run dev -- --host 127.0.0.1` running on port 5173, run
`npm run test:smoke` to verify real Worker-to-Neon connectivity and subscription
deduplication. It checks the development environment and removes its temporary
synthetic subscription in a `finally` block.

The check command runs application/tooling typechecks, API/client/authorization/environment
tests, real PostgreSQL migration/constraint tests through in-memory PGlite, migration
metadata checks, and the Vite client/Worker production build. CI runs the same
command. PGlite does not validate Neon networking; `/api/ready` is the deployed
connectivity check.

Production is configured as the explicit Wrangler `production` environment; a
local build does not publish anything. Before a future production release, load
the **main** branch URL into the production Worker's `DATABASE_URL` secret and
apply migrations explicitly with a separate ignored environment file:

```sh
REVA_ENV_FILE=.env.production ALLOW_PRODUCTION_MIGRATIONS=true npm run db:migrate
```

That file must contain `APP_ENV=production`, `NEON_BRANCH=main`, the direct main
branch URL and `PRODUCTION_DATABASE_HOST` independently checked against the main
branch endpoint. Supply the opt-in only for a reviewed run.
Do not seed production. Use `CLOUDFLARE_ENV=production npm run build` when building
the production Worker with the Vite integration. Configure actual hosting secrets
before deploying; the old `deploy.json` alone does not provision secrets. Verify
both health endpoints after deployment. Authentication, social API approvals,
storage uploads, rate limiting for public launch, live payments, provider callbacks,
and buyer/seller dashboards remain later-stage work.

## Stage 1 verification

The development baseline, seed and storefront migration were applied successfully. Automated checks
cover fresh migration replay, upgrades with existing records, variant and content isolation, guest orders, tracking revocation, manual payment verification, money/stock constraints, cart store isolation, order
idempotency, request validation, error responses, access guards and environment
guards. The local Worker smoke test verified readiness and actual persistence.
Production has not been deployed or seeded.

Compatible dependency updates fixed the reported Vite, Hono and Cloudflare-tooling
advisories. npm still reports four moderate advisories in the development-only
Drizzle Kit → esbuild-kit → esbuild dependency chain. The advertised automatic
fix is a breaking Drizzle Kit downgrade; it was not applied. These packages are
not part of the deployed Worker. Do not expose migration tooling as a public
development server; revisit this chain when Drizzle Kit releases a compatible fix.


## MVP and launch readiness

Keep the feature set small. Apply the same data protection, migration and
recovery requirements to every feature before it handles real customer data.
A passing development build is evidence for the tested paths only.

### Every schema change

- Append migrations. Preserve applied SQL, timestamps and ordering. Use
  `npm run db:verify` to compare the database ledger with the local files without
  applying changes. It checks hashes and timestamps, not arbitrary live schema
  drift. Compare schema definitions separately before promotion.
- The migration runner acquires one session advisory lock, checks that applied
  history is an intact prefix, runs Drizzle and verifies the result. If history
  differs, investigate the target and restore the original migration files.
  Never edit the ledger to bypass a mismatch.
- Test a clean install and an upgrade from populated data. Include ownership,
  duplicate submissions, null values, expired credentials and failure cases.
  For large changes separate new columns, backfill, validation and eventual
  removal. Keep the previous application version usable during rollout.
- Before promotion rehearse on an isolated branch with representative data.
  Record migration duration, locks, row counts and recovery steps. Verify a
  restore and confirm the old application can still serve requests.

### Open release checks

| Before enabling | Evidence required |
| --- | --- |
| Seller access | Verified sessions, restricted runtime database permissions, private drafts, owner-only writes and negative tests across two sellers including fulfilment events |
| Guest data | Encryption and key rotation, retention and deletion policy, rate limits, token rotation, concurrent link issuance and order closure tests, no sensitive logs |
| Checkout | Atomic stock allocation and release, concurrent last-unit tests, validated prices, delivery fees and order totals, retry-safe order creation |
| Payments | Verified destination and amount, no duplicate settlement, separate sandbox and live credentials, provider confirmation, manual verification, refund and reconciliation tests |
| Public traffic | Production configuration review, dependency review, load tests, monitored error rates and latency, alerts, backup restore rehearsal and documented incident response |
| Marketplace expansion | Publication filters, cross-store access tests, representative search query plans and pagination at the expected catalogue size |

These checks are pending until the relevant workflows are implemented and
tested. Apply the relevant checks before a pilot using real buyers or funds.


## Stage 2 seller registration

Use /signup or /signin on http://127.0.0.1:5173 or http://localhost:5173.
The development Worker exposes its public branch auth endpoint at /api/auth/config.
Configure NEON_AUTH_BASE_URL alongside the corresponding database on each branch.
Use required email OTP verification with automatic sign-in after verification.
The SDK handles credentials directly. The Worker checks the signed subject against
the branch keys and the active verified identity and session in neon_auth.
POST /api/seller/registration checks status and records consent only when the
current terms version is supplied. Migration 0002 adds nullable consent fields.
No store is created. Guest shopping needs no identity.

Before release, review the preview notices, set production origins, Google
credentials and SMTP, verify real email and Google flows including logout and
session expiry, and test abuse limits. Do not reuse development auth in production.

### Seller registration acceptance

The project owner confirmed both registration paths in development. Email
registration passed with full name, password confirmation and email code
verification. Google registration also passed. These checks used the shared
Neon sender. Repeat delivery checks when switching to branded email.

### REVA verification emails

The optional Worker route POST /api/auth/email handles signed Neon Auth
`send.otp` email events. The template includes the REVA monogram, a plain-text
alternative and the expiry in Nairobi time. The delivery adapter uses Resend.
No webhook is enabled by a Git push. Keep shared delivery until the new sender
is ready. Google consent-screen branding is a separate OAuth configuration.

1. Verify a sending domain in Resend. Set AUTH_EMAIL_FROM to a bare address
   on that domain and RESEND_API_KEY as a Worker secret. Never put the key
   in client variables, Git or logs.
2. Deploy the Worker over HTTPS with the matching branch NEON_AUTH_BASE_URL.
   Ensure requests without a signature fail with 401. A 503 means configuration
   is incomplete.
3. Register the URL ending in /api/auth/email for send.otp only on the matching
   development branch. Preserve existing webhook settings. This replaces shared
   delivery for that event. Do not subscribe SMS or magic links to this route.
4. Test registration, resend and actual code verification in a controlled inbox.
   Check sender, image, subject, expiry and spam placement. Monitor non-2xx
   responses without logging request bodies. Restore the previous webhook
   settings if delivery fails. Repeat independently before production.
