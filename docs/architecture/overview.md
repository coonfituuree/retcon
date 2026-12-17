# My backend architecture

This page describes the current executable architecture. The [future microservice architecture](../future/06-target-architecture.md) describes the planned services for container accounting, settlements, logistics and tracking.

Nginx exposes Auth and the BFF. Registry accepts private gRPC calls from the BFF. Auth owns its PostgreSQL database and Redis session store. The public workspace read uses either a Redis-backed browser cookie or an RS256 Bearer JWT.

```mermaid
flowchart LR
  Client["HTTP client"] --> Gateway["Nginx :8080"]
  Gateway -->|Account HTTP| Auth["Auth :3001 HTTP / :50051 gRPC"]
  Gateway -->|Workspace, directories and partner links| BFF["BFF :3002"]
  BFF -->|HTTP session check| Auth
  BFF -->|gRPC workspace and partner lookup| Auth
  BFF -->|gRPC directories and partner links| Registry["Registry :50052"]
  Registry --> RegistryDB[("Registry PostgreSQL")]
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
| BFF                 | HTTP workspace and directory API with signed gRPC context                             |
| Registry            | Organization-scoped counterparties, sites, products and packaging types               |
| Shared contracts    | Roles, principal claims and the versioned Protobuf contract                           |

## Data

The Auth database stores organizations, users, sessions, refresh_tokens, auth_challenges and oauth_accounts. A user belongs to one organization, a session to one user, and refresh records to one session. Email is globally unique in Identity.

I register the organization and its ADMIN transactionally. If confirmation is required, the session starts after the user verifies the email and signs in. During refresh I lock the session row, reread the token, consume it and issue its replacement. Reuse of a consumed token revokes the family.

Registry owns `registry_entries`. Only administrators can edit records. A site can refer to a counterparty within the same organization. [Partner links](../prototype/api.md#partner-links) connect a supplier's local counterparty to a seller organization. Auth checks the inviting administrator and resolves both organization names. Registry keeps their names at invitation time, the decision history in `partner_links` and the permitted sites in `partner_link_sites`.

Registry checks the signed caller against both parties and the current link state on each read. Only the selected sites are shared. Revoking a link stops subsequent reads even if the caller keeps the same session. Expired invitations disappear from queries immediately. A replacement invitation marks the old row expired in the same transaction.

## Decisions

I choose NestJS for the requested TypeScript architecture, TypeORM and PostgreSQL for transactional relational data, bcrypt for passwords, and jsonwebtoken for RS256 signing and verification. I use ConfigService rather than a custom settings service, and class-validator rather than a separate validation framework.

I use Google OAuth for optional sign-in and SMTP for email challenges. PostgreSQL stores hashes of one-time tokens, and Redis holds short-lived OAuth state. Provider tokens are used during the Google exchange. TypeORM applies versioned schema migrations at startup.

## Project context and diagrams

I distinguish the target product from the current executable components. Operators will capture business operations, administrators will manage access and review discrepancies, and auditors will inspect history. Identity and directory operations are implemented. Inventory movements and reconciliation remain planned.

![Project context](../diagrams/context.svg)

![Use cases](../diagrams/use-cases.svg)

![Identity component diagram](../diagrams/components.svg)

I keep editable sources and exports in the [diagram directory](../diagrams/README.md). Current Identity requirements map to Auth and its PostgreSQL tables; planned accounting requirements have no executable service in this revision. The [workspace decision](../decisions/0001-workspace-grpc.md) describes the HTTP and gRPC boundary.
