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
    shared/
  shared/contracts/
  shared/platform/
    src/redis/
  scripts/
  compose.yaml
```

I keep one DTO and entity per file. Auth uses its own database. Shared packages contain Identity contracts and reusable HTTP infrastructure.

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

I need Node.js >=22.14, pnpm 10.34.x and a running Docker installation with Compose v2. Setup generates random database, Redis and session secrets and a 3072-bit RSA key pair in .secrets. It preserves existing values and appends missing Auth integration settings to an existing .env. Neither .env nor private keys belong in Git or the image.

The gateway exposes http://localhost:8080/api/v1. PostgreSQL is bound to localhost:5433, database retcon_auth and user retcon_auth; the password is in local .env. I stop with pnpm down, which preserves the volume. Changing an environment password does not rotate an already initialized PostgreSQL user's password.

Redis is bound to localhost:6379 and requires the generated REDIS_PASSWORD. Compose connects Auth to redis:6379, while local Node.js uses REDIS_URI from .env. Redis persists data in its own volume. The gateway mounts the repository-level infra/nginx.conf.

## Local Node.js

I run pnpm setup:local after updating the repository, then use pnpm infra:up and pnpm dev instead of pnpm up. infra:up starts PostgreSQL and Redis. Auth is available at http://localhost:3001/api/v1 and Swagger at http://localhost:3001/docs. Shared-package changes require a rebuild or dev restart. Full Compose disables public Swagger and does not expose Auth directly.

## Configuration

I load environment values in one configuration factory and read them through the standard ConfigService:

```typescript
const config = app.get(ConfigService);
await app.listen(
  config.getOrThrow<number>("http.port"),
  config.getOrThrow<string>("http.host"),
);
```

Providers receive ConfigService through constructor injection. My factory validates and transforms values with class-transformer / class-validator; the generic parameter alone does not convert strings. The namespaces include http, database, redis, session, jwt, auth and authFeatures.

ConfigModule uses skipProcessEnv to prevent fallback to unvalidated values. Local dev loads .env through Node's --env-file; Compose supplies environment values. ignoreEnvFile prevents implicit duplicate loading. A standalone start therefore requires an already prepared environment.

I configure HTTP host, body size, timeouts, CORS, logging, throttling, database pool/retries/timeouts and token lifetimes in .env.example. Existing files remain usable because optional settings have defaults. Auth route-specific limits remain explicit @Throttle policies.

## Redis and browser-session middleware

RedisService owns the node-redis client. It connects during Nest initialization, limits initial retries and command duration, and reconnects after an established connection is lost. Readiness checks PostgreSQL and Redis.

Express sessions use connect-redis. Credential sign-in and successful Google sign-in regenerate the session ID and set the Redis-backed cookie. Logout revokes the SQL session and removes the browser cookie. AccessGuard resolves the current session, user, organization and role for cookies and JWTs. RolesGuard applies route-specific role rules. Cookie-authenticated writes require an Origin from CORS_ORIGINS.

SESSION_MAX_AGE accepts durations such as 7d and sets a fixed Redis lifetime. A blank SESSION_DOMAIN creates a host-only cookie. Local HTTP uses SESSION_SECURE=false. Production requires HTTPS, secure and HttpOnly cookies and a trusted proxy that reports the request scheme. Cross-origin browser calls use credentials: "include". For a frontend on a separate site, use SESSION_SAME_SITE=none with HTTPS. For Swagger writes on localhost, include the Swagger origin in CORS_ORIGINS.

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

GET /api/v1/health/live checks the process; /health/ready on the same service prefix checks PostgreSQL and Redis. Gateway /health checks Nginx only. Logs include request IDs and omit bodies, query strings and credentials.

TypeORM applies versioned migrations at startup under a PostgreSQL transaction lock, on both empty databases and existing Retcon databases. Schema synchronization is disabled in all environments. The Auth database user needs schema migration permissions.
