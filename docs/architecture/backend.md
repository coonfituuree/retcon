# My backend setup and configuration

## Layout

```text
infra/nginx.conf
services/
  auth/src/
    config/
    database/
    modules/auth/
    modules/users/
    modules/organizations/
    modules/workspace/
    shared/
  bff/src/
  commerce/src/
    database/migrations/
  inventory/src/
    database/migrations/
  registry/src/
    database/migrations/
  logistics/src/
    database/migrations/
  documents/src/
    database/migrations/
  reporting/src/
  notifications/src/
    database/migrations/
  tracking/src/
    database/migrations/
  settlements/src/
    database/migrations/
  shared/contracts/proto/
  shared/platform/
    src/redis/
  scripts/
  compose.yaml
```

I keep one DTO and entity per file. Auth, Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents and Notifications have separate databases. Shared packages contain gRPC contracts, migration helpers and HTTP infrastructure.

## Full local stack

From the repository root:

```powershell
cd services
pnpm install --frozen-lockfile
pnpm setup:local
pnpm up
docker compose ps
docker compose logs -f auth
```

I need Node.js >=22.14, pnpm 10.34.x and a running Docker installation with Compose v2. Setup generates random database, Redis, session and RPC secrets and a 3072-bit RSA key pair in .secrets. It fills missing keys from `.env.example`, including Auth, HTTP and database settings. It keeps configured values and reuses the existing password when completing a connection URL. On Linux it sets `.env` permissions to 600. Before replacing template placeholders or a development session secret shorter than 32 characters it saves the previous file under `.secrets/env-before-upgrade-*`. A new session secret requires a fresh browser login. Neither .env nor private keys belong in Git or the image.

The gateway exposes http://localhost:8080/api/v1. Auth uses `retcon_auth` on `localhost:5433`. Registry uses `retcon_registry` on `localhost:5434`. Inventory uses `retcon_inventory` on `localhost:5435`. Commerce uses `retcon_commerce` on `localhost:5436`. Settlements uses `retcon_settlements` on `localhost:5437`. Logistics uses `retcon_logistics` on `localhost:5438`. Tracking uses `retcon_tracking` on `localhost:5439`. Documents uses `retcon_documents` on `localhost:5440`. Notifications uses `retcon_notifications` on `localhost:5441`. Each database user has the same name as its database. I stop with pnpm down, which preserves the volume. Changing an environment password does not rotate an already initialized PostgreSQL user's password.

Redis is bound to localhost:6379 and requires the generated REDIS_PASSWORD. Compose connects Auth to redis:6379, while local Node.js uses REDIS_URI from .env. Redis persists data in its own volume. The gateway mounts the repository-level infra/nginx.conf.

## Local Node.js

I run pnpm setup:local after updating the repository, then use pnpm infra:up and pnpm dev instead of pnpm up. `pnpm infra:up` starts all nine databases and Redis. `pnpm dev` starts Auth, Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications, Reporting and the BFF. Auth is available at http://localhost:3001/api/v1 and BFF at http://localhost:3002/api/v1. Each serves Swagger under /docs when enabled. Shared-package changes require a rebuild or dev restart. Compose exposes HTTP through Nginx and disables public Swagger.

## Configuration

I load environment values in one configuration factory and read them through the standard ConfigService:

```typescript
const config = app.get(ConfigService);
await app.listen(
  config.getOrThrow<number>("http.port"),
  config.getOrThrow<string>("http.host"),
);
```

Providers receive ConfigService through constructor injection. My factory validates and transforms values with class-transformer / class-validator; the generic parameter alone does not convert strings. The namespaces include http, database, redis, session, jwt, auth, authFeatures, authHttp and workspaceRpc.

ConfigModule uses skipProcessEnv to prevent fallback to unvalidated values. Local dev loads .env through Node's --env-file; Compose supplies environment values. ignoreEnvFile prevents implicit duplicate loading. A standalone start therefore requires an already prepared environment.

I configure HTTP host, body size, timeouts, CORS, logging, throttling, database pool/retries/timeouts and token lifetimes in .env.example. Existing files remain usable because optional settings have defaults. Auth route-specific limits remain explicit @Throttle policies.

## BFF and gRPC

| Setting                             | Local Node.js default                                  |
| ----------------------------------- | ------------------------------------------------------ |
| BFF_PORT                            | 3002                                                   |
| AUTH_GRPC_BIND                      | 127.0.0.1:50051                                        |
| BFF_AUTH_GRPC_TARGET                | 127.0.0.1:50051                                        |
| BFF_AUTH_HTTP_URL                   | http://127.0.0.1:3001                                  |
| BFF_AUTH_HTTP_TIMEOUT_MS            | 2000                                                   |
| BFF_GRPC_TIMEOUT_MS                 | 2000                                                   |
| DOCUMENTS_GRPC_BIND                 | 127.0.0.1:50058                                        |
| BFF_DOCUMENTS_GRPC_TARGET           | 127.0.0.1:50058                                        |
| BFF_DOCUMENTS_TIMEOUT_MS            | 10000                                                  |
| DOCUMENTS_COMMERCE_GRPC_TARGET      | 127.0.0.1:50054                                        |
| REPORTING_GRPC_BIND                 | 127.0.0.1:50060                                        |
| BFF_REPORTING_GRPC_TARGET           | 127.0.0.1:50060                                        |
| BFF_REPORTING_TIMEOUT_MS            | 18000                                                  |
| REPORTING_INVENTORY_GRPC_TARGET     | 127.0.0.1:50053                                        |
| REPORTING_SETTLEMENTS_GRPC_TARGET   | 127.0.0.1:50055                                        |
| REPORTING_DOCUMENTS_GRPC_TARGET     | 127.0.0.1:50058                                        |
| NOTIFICATIONS_GRPC_BIND             | 127.0.0.1:50059                                        |
| BFF_NOTIFICATIONS_GRPC_TARGET       | 127.0.0.1:50059                                        |
| BFF_NOTIFICATIONS_TIMEOUT_MS        | 10000                                                  |
| NOTICES_GRPC_TARGET                 | 127.0.0.1:50059                                        |
| NOTIFICATIONS_REGISTRY_GRPC_TARGET  | 127.0.0.1:50052                                        |
| NOTIFICATIONS_INVENTORY_GRPC_TARGET | 127.0.0.1:50053                                        |
| NOTIFICATIONS_TRACKING_GRPC_TARGET  | 127.0.0.1:50057                                        |
| TRACKING_GRPC_BIND                  | 127.0.0.1:50057                                        |
| BFF_TRACKING_GRPC_TARGET            | 127.0.0.1:50057                                        |
| BFF_TRACKING_TIMEOUT_MS             | 10000                                                  |
| TRACKING_LOGISTICS_GRPC_TARGET      | 127.0.0.1:50056                                        |
| TRACKING_STALE_SECONDS              | 60                                                     |
| TRACKING_SHARE_MINUTES              | 30                                                     |
| TRACKING_RETENTION_DAYS             | 7                                                      |
| LOGISTICS_GRPC_BIND                 | 127.0.0.1:50056                                        |
| BFF_LOGISTICS_GRPC_TARGET           | 127.0.0.1:50056                                        |
| BFF_LOGISTICS_TIMEOUT_MS            | 10000                                                  |
| LOGISTICS_COMMERCE_GRPC_TARGET      | 127.0.0.1:50054                                        |
| LOGISTICS_AUTH_GRPC_TARGET          | 127.0.0.1:50051                                        |
| SETTLEMENTS_GRPC_BIND               | 127.0.0.1:50055                                        |
| BFF_SETTLEMENTS_GRPC_TARGET         | 127.0.0.1:50055                                        |
| BFF_SETTLEMENTS_TIMEOUT_MS          | 10000                                                  |
| SETTLEMENTS_COMMERCE_GRPC_TARGET    | 127.0.0.1:50054                                        |
| SETTLEMENTS_INVENTORY_GRPC_TARGET   | 127.0.0.1:50053                                        |
| COMMERCE_GRPC_BIND                  | 127.0.0.1:50054                                        |
| BFF_COMMERCE_GRPC_TARGET            | 127.0.0.1:50054                                        |
| BFF_COMMERCE_TIMEOUT_MS             | 10000                                                  |
| COMMERCE_REGISTRY_GRPC_TARGET       | 127.0.0.1:50052                                        |
| COMMERCE_INVENTORY_GRPC_TARGET      | 127.0.0.1:50053                                        |
| INVENTORY_GRPC_BIND                 | 127.0.0.1:50053                                        |
| BFF_INVENTORY_GRPC_TARGET           | 127.0.0.1:50053                                        |
| INVENTORY_REGISTRY_GRPC_TARGET      | 127.0.0.1:50052                                        |
| REGISTRY_GRPC_BIND                  | 127.0.0.1:50052                                        |
| BFF_REGISTRY_GRPC_TARGET            | 127.0.0.1:50052                                        |
| REGISTRY_RPC_SECRET                 | Separate 64-character hex key generated by setup:local |
| WORKSPACE_RPC_SECRET                | 64 hex characters generated by setup:local             |

Share `WORKSPACE_RPC_SECRET` between Auth and the BFF. Auth can start in HTTP-only mode without this setting. Compose binds gRPC inside the Auth container and routes the BFF to auth:50051 over the backend network. Nginx forwards workspace, [directory](../prototype/api.md#registry), [partner](../prototype/api.md#partner-links), [inventory](../prototype/api.md#inventory), [commerce](../prototype/api.md#commerce), [settlements](../prototype/api.md#settlements), [logistics](../prototype/api.md#logistics), [tracking](../prototype/api.md#tracking), [documents](../prototype/api.md#documents), [notifications](../prototype/api.md#notifications) and [reports](../prototype/api.md#reporting) to the BFF on the gateway's HTTP port 8080.

Run `pnpm setup:local` in `services/` to add missing settings to an existing `.env`. Local Registry uses `REGISTRY_DATABASE_URL`. Compose supplies the internal database URL from `REGISTRY_DB_PASSWORD` and connects the BFF to `registry:50052`. Only Registry and the BFF need `REGISTRY_RPC_SECRET`. Without this key a standalone BFF skips Registry readiness and returns 503 for authenticated directory requests.

Local Inventory uses `INVENTORY_DATABASE_URL`. In Compose it connects to `inventory-db:5432` using `INVENTORY_DB_PASSWORD`. Setup generates separate keys for BFF calls to Inventory (`INVENTORY_RPC_SECRET`) and Inventory reads from Registry (`INVENTORY_REGISTRY_RPC_SECRET`). A standalone BFF without its Inventory key returns 503 on authenticated Inventory requests.

Commerce uses `COMMERCE_DATABASE_URL` locally and `commerce-db:5432` with `COMMERCE_DB_PASSWORD` in Compose. Run `pnpm setup:local` from `services/` before upgrading. It adds the BFF key (`COMMERCE_RPC_SECRET`) and separate read keys for Registry (`COMMERCE_REGISTRY_RPC_SECRET`) and Inventory (`COMMERCE_INVENTORY_RPC_SECRET`). Allow time for these calls when adjusting `BFF_COMMERCE_TIMEOUT_MS`.

Run `pnpm setup:local` before starting the upgraded services. Settlements uses `SETTLEMENTS_DATABASE_URL` locally and `settlements-db:5432` with `SETTLEMENTS_DB_PASSWORD` in Compose. The BFF uses `SETTLEMENTS_RPC_SECRET`. The service reads Commerce and Inventory with separate `SETTLEMENTS_COMMERCE_RPC_SECRET` and `SETTLEMENTS_INVENTORY_RPC_SECRET` keys. Stop old Commerce writers before applying its migration. The migration indexes existing deliveries for the first statement.

Logistics uses `LOGISTICS_DATABASE_URL` locally and `logistics-db:5432` with `LOGISTICS_DB_PASSWORD` in Compose. Run `pnpm setup:local` in `services/` before upgrading. This generates `LOGISTICS_RPC_SECRET` for BFF requests and independent `LOGISTICS_AUTH_RPC_SECRET` and `LOGISTICS_COMMERCE_RPC_SECRET` keys for driver and order reads.

Tracking uses `TRACKING_DATABASE_URL` locally and `tracking-db:5432` with `TRACKING_DB_PASSWORD` in Compose. Run `pnpm setup:local` before starting the services. It generates separate keys for BFF → Tracking (`TRACKING_RPC_SECRET`) and Tracking → Logistics (`TRACKING_LOGISTICS_RPC_SECRET`). The second key authorizes only `ResolveTracking`.

Tracking removes old positions at startup and hourly, based on server receipt time. Sessions and their command records expire from storage after the retention period measured from session expiry. Review the sharing window and retention settings before the pilot.

Run `pnpm setup:local` before upgrading all services together. It adds database credentials, BFF keys, separate producer keys and read-only integration keys. Documents and Notifications use `DOCUMENTS_DATABASE_URL` and `NOTIFICATIONS_DATABASE_URL` locally. Compose supplies the corresponding database hosts and passwords.

Commerce, Tracking and Documents write a notice to their own database in the business transaction. Each relay claims up to 20 rows every three seconds with a 30-second lease. Missing publisher keys leave the queue pending. Failed calls retry with increasing delays and jitter. After 12 failed attempts the row stays in the source database for review. The inbox deduplicates a repeated delivery.

Inspect the queue on the affected producer. After correcting the cause, requeue just the selected exhausted row with its original key. Bind `$1` to the row ID.

```sql
SELECT id, attempts, next_attempt FROM notice_outbox
WHERE delivered_at IS NULL ORDER BY id LIMIT 50;

UPDATE notice_outbox SET attempts = 0, next_attempt = now()
WHERE id = $1 AND delivered_at IS NULL AND next_attempt IS NULL;
```

Reporting runs without a separate database. Run `pnpm setup:local` to generate `REPORTING_RPC_SECRET` and the separate `REPORTING_INVENTORY_RPC_SECRET`, `REPORTING_SETTLEMENTS_RPC_SECRET` and `REPORTING_DOCUMENTS_RPC_SECRET` keys. Restart the source services with the matching keys. The Reporting health RPC checks the process. Each report requires its own upstream reads.

The prototype limits full site history to 10,000 movements and an account journal to 2,000 entries or 3,000,000 serialized JSON bytes. These caps apply before period filtering. The BFF returns 422 for oversized sources and 409 for inconsistent balances. Larger datasets require paged snapshots with a fixed cutoff.

BFF readiness checks Auth HTTP readiness, the workspace channel and the configured Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications and Reporting `Check` RPCs. Registry checks that its directory and partner tables are accessible. From services, run `pnpm build` followed by `pnpm test:grpc` to check the request path and failure mapping without running Docker or starting PostgreSQL or Redis. The [API walkthrough](../prototype/api.md#workspace-read) has a live request example.

## Redis and browser-session middleware

RedisService owns the node-redis client. It connects during Nest initialization, limits initial retries and command duration, and reconnects after an established connection is lost. Readiness checks PostgreSQL and Redis.

Express sessions use connect-redis. Credential sign-in and successful Google sign-in regenerate the session ID and set the Redis-backed cookie. Logout revokes the SQL session and removes the browser cookie. AccessGuard resolves the current session, user, organization and role for cookies and JWTs. RolesGuard applies route-specific role rules. Cookie-authenticated writes require an Origin from CORS_ORIGINS.

SESSION_MAX_AGE accepts durations such as 7d and sets a fixed Redis lifetime. A blank SESSION_DOMAIN creates a host-only cookie. Local HTTP uses SESSION_SECURE=false. Production requires HTTPS, secure and HttpOnly cookies and a trusted proxy that reports the request scheme. Cross-origin browser calls use credentials: "include". For a frontend on a separate site, use SESSION_SAME_SITE=none with HTTPS. For Swagger writes on localhost, include the Swagger origin in CORS_ORIGINS.

## Platform moderators

Let Auth apply its migrations before creating the first moderator. Run these commands from `services/` in a private terminal using the intended `AUTH_DATABASE_URL`. Choose a dedicated platform address.

```sh
pnpm moderator create reviewer@example.test
```

Save the generated password in a password manager. The command displays it once. For a running Compose installation, the equivalent command is `docker compose exec auth node scripts/moderator.mjs create reviewer@example.test`.

Use `pnpm moderator disable reviewer@example.test` to block login. Use `pnpm moderator rotate reviewer@example.test` to generate a new password and enable the account again. Both operations invalidate all its bearer tokens. See the [review procedure](../prototype/api.md#company-moderation).

Back up the Auth database before upgrading. The migration preserves existing access decisions as ACTIVE or SUSPENDED and clears outstanding sessions and challenges for inactive companies. Legacy entries have source LEGACY and no submitted application or legal form. New companies start in PENDING. Deploy the new registration form and response handling with Auth. Reverting this migration requires restoring a backup.

## Email, Google OAuth and reCAPTCHA

| Setting                                                 | Purpose                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| AUTH_REQUIRE_EMAIL_VERIFICATION                         | Require confirmation for new password accounts. Existing accounts can sign in and confirm their email when SMTP is configured. |
| AUTH_FRONTEND_URL                                       | Frontend origin for confirmation, reset and OAuth result links.                                                                |
| AUTH_PUBLIC_URL                                         | Public backend origin. Use http://localhost:8080 through Compose or http://localhost:3001 when running Auth directly.          |
| MAIL_HOST, MAIL_PORT, MAIL_FROM                         | SMTP host, optional port and sender email. Defaults are 465 with implicit TLS and 587 with STARTTLS.                           |
| MAIL_LOGIN, MAIL_PASSWORD                               | SMTP credentials if the mail server requires authentication.                                                                   |
| MAIL_SECURE, MAIL_REQUIRE_TLS                           | Use implicit TLS or require STARTTLS.                                                                                          |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET                  | Enable Google OAuth. Register AUTH_PUBLIC_URL plus /api/v1/auth/oauth/callback/google as the callback in Google Cloud.         |
| GOOGLE_RECAPTCHA_SECRET_KEY, GOOGLE_RECAPTCHA_HOSTNAMES | Enable reCAPTCHA v3 on credential and recovery routes. Supply a comma-separated list of eligible frontend hostnames.           |

With a blank MAIL_HOST, the demo can use password sign-in and JWT refresh without SMTP. Email verification is required to enable email-based 2FA. Google OAuth uses authorization code flow, PKCE and a one-time state bound to the browser session. A configured Google account can be linked by a signed-in Retcon user. The initial sign-in for a new Google identity checks the registration flag and creates a separate organization.

## Security and operation

I use bcrypt.hash / compare, with configurable cost 12 by default and a 72-byte password boundary. New passwords require at least 12 characters. JWT uses RS256 with issuer, audience, user, tenant, role, session and expiry. Refresh tokens are 48 random bytes encoded as hex; only SHA-256 lookup hashes are stored.

Revocation invalidates browser sessions, JWTs and refresh tokens. Refresh families have a fixed lifetime, normally 30 days. Clients must serialize refresh requests because replay detection revokes a family when requests reuse a token.

GET /api/v1/health/live checks Auth or the BFF. Auth readiness checks PostgreSQL and Redis. Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications and Reporting expose health over gRPC only. Gateway /health checks Nginx only. Logs include request IDs and omit bodies, query strings and credentials.

TypeORM applies versioned migrations at startup under a PostgreSQL transaction lock, on both empty databases and existing Retcon databases. Schema synchronization is disabled in all environments. All three database users need migration permissions in their own databases.
