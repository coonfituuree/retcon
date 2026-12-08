# My Auth architecture

This page describes the current executable architecture. The [future microservice architecture](../future/06-target-architecture.md) covers gRPC services for container accounting, settlements, logistics and tracking; those services are not implemented in this baseline.

I run one NestJS service, its PostgreSQL database, and Redis for browser sessions and OAuth state. Nginx provides the public entry point. My HTTP client uses the API; a working frontend is outside this delivery. Protected routes accept either the Redis-backed cookie or an RS256 Bearer JWT.

```mermaid
flowchart LR
  Client["HTTP client"] --> Gateway["Nginx :8080"]
  Gateway --> Auth["Auth :3001"]
  Auth --> DB[("Auth PostgreSQL")]
  Auth --> Redis[("Redis session store")]
```

## Modules and ownership

| Module              | My responsibility                                                                     |
| ------------------- | ------------------------------------------------------------------------------------- |
| ConfigurationModule | Standard ConfigModule and validated settings                                          |
| DatabaseModule      | TypeOrmModule.forRootAsync using ConfigService                                        |
| AuthModule          | Registration, sessions, refresh, email verification, 2FA, recovery and Google sign-in |
| UsersModule         | Current profile and ADMIN user creation                                               |
| OrganizationsModule | Organization entity                                                                   |
| PlatformModule      | HTTP middleware, logging, errors, throttling and health                               |
| Shared contracts    | Roles and required principal claims                                                   |

## Data

PostgreSQL stores organizations, users, sessions, refresh_tokens, auth_challenges and oauth_accounts. A user belongs to one organization, a session to one user, and refresh records to one session. Email is globally unique in Identity.

I register the organization and its ADMIN transactionally. If confirmation is required, the session starts after the user verifies the email and signs in. During refresh I lock the session row, reread the token, consume it and issue its replacement. Reuse of a consumed token revokes the family.

## Decisions

I choose NestJS for the requested TypeScript architecture, TypeORM and PostgreSQL for transactional relational data, bcrypt for passwords, and jsonwebtoken for RS256 signing and verification. I use ConfigService rather than a custom settings service, and class-validator rather than a separate validation framework.

I use Google OAuth for optional sign-in and SMTP for email challenges. PostgreSQL stores hashes of one-time tokens, and Redis holds short-lived OAuth state. Provider tokens are used during the Google exchange. TypeORM applies versioned schema migrations at startup.

## Project context and diagrams

I distinguish the target product from the current executable components. Operators will capture business operations, administrators will manage access and review discrepancies, and auditors will inspect history. The business scenarios are planned; only Identity scenarios are implemented.

![Project context](../diagrams/context.svg)

![Use cases](../diagrams/use-cases.svg)

![Current component diagram](../diagrams/components.svg)

I keep editable sources and exports in the [diagram directory](../diagrams/README.md). Current Identity requirements map to Auth and its PostgreSQL tables; planned accounting requirements have no executable service in this revision. My [decisions](../decisions/README.md) describe the current choices.
