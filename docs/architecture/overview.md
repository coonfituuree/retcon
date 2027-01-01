# My backend architecture

This page describes the current executable architecture. The [future microservice architecture](../future/06-target-architecture.md) covers the longer-term design.

Nginx exposes Auth and the BFF. Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications and Reporting accept private gRPC calls from the BFF. Auth owns its PostgreSQL database and Redis session store. The public workspace read uses either a Redis-backed browser cookie or an RS256 Bearer JWT.

```mermaid
flowchart LR
  Client["HTTP client"] --> Gateway["Nginx :8080"]
  Gateway -->|Account HTTP| Auth["Auth :3001 HTTP / :50051 gRPC"]
  Gateway -->|Workspace, directories, stock, orders, settlements and trips| BFF["BFF :3002"]
  BFF -->|HTTP session check| Auth
  BFF -->|gRPC workspace and partner lookup| Auth
  BFF -->|gRPC directories and partner links| Registry["Registry :50052"]
  BFF -->|gRPC movements and balances| Inventory["Inventory :50053"]
  Inventory -->|gRPC scope and directory reads| Registry
  BFF -->|gRPC contracts and orders| Commerce["Commerce :50054"]
  Commerce -->|gRPC sites and catalog| Registry
  Commerce -->|gRPC receipts| Inventory
  BFF -->|gRPC statements and entries| Settlements["Settlements :50055"]
  Settlements -->|gRPC confirmed deliveries| Commerce
  Settlements -->|gRPC receipt status| Inventory
  BFF -->|gRPC fleet and trips| Logistics["Logistics :50056"]
  BFF -->|gRPC handovers| Documents["Documents :50058"]
  Documents -->|Accepted line| Commerce
  Documents --> DocumentsDB[("Documents PostgreSQL")]
  BFF -->|gRPC reports| Reporting["Reporting :50060"]
  Reporting -->|Movements and sync results| Inventory
  Reporting -->|Account journal| Settlements
  Reporting -->|Handover history| Documents
  BFF -->|gRPC inbox| Notifications["Notifications :50059"]
  Documents -.->|Review events| Notifications
  Commerce -.->|Due dates| Notifications
  Tracking -.->|Approaches| Notifications
  Notifications -->|Active sites| Registry
  Notifications -->|Outstanding returns| Inventory
  Notifications -->|Active window| Tracking
  Notifications --> NoticesDB[("Notifications PostgreSQL")]
  BFF -->|gRPC positions| Tracking["Tracking :50057"]
  Tracking -->|gRPC active trip and stop| Logistics
  Tracking --> TrackingDB[("Tracking PostgreSQL")]
  Logistics -->|gRPC driver lookup| Auth
  Logistics -->|gRPC orders and acceptances| Commerce
  Logistics --> LogisticsDB[("Logistics PostgreSQL")]
  Settlements --> SettlementsDB[("Settlements PostgreSQL")]
  Commerce --> CommerceDB[("Commerce PostgreSQL")]
  Inventory --> InventoryDB[("Inventory PostgreSQL")]
  Registry --> RegistryDB[("Registry PostgreSQL")]
  Auth --> DB[("Auth PostgreSQL")]
  Auth --> Redis[("Redis session store")]
```

## Modules and ownership

| Module              | My responsibility                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| ConfigurationModule | Standard ConfigModule and validated settings                                                              |
| DatabaseModule      | TypeOrmModule.forRootAsync using ConfigService                                                            |
| AuthModule          | Company applications, moderation, sessions, refresh, email verification, 2FA, recovery and Google sign-in |
| UsersModule         | Current profile and ADMIN user creation                                                                   |
| OrganizationsModule | Organization entity                                                                                       |
| PlatformModule      | HTTP middleware, logging, errors, throttling and health                                                   |
| BFF                 | HTTP workspace and directory API with signed gRPC context                                                 |
| Inventory           | Item and lot state, reservations, QR identifiers, movements and outstanding returns                       |
| Commerce            | Contract versions, orders, partial handovers and pickup requests                                          |
| Settlements         | Charges, payment allocations, deposits, adjustments and statements                                        |
| Documents           | Handover snapshots, revision history, decisions and evidence                                              |
| Reporting           | Period calculations, journal reconciliation and cross-service audit history                               |
| Notifications       | Deduplicated in-app notices, user settings and read times                                                 |
| Tracking            | Device sessions, GPS history, location quality and sharing windows                                        |
| Logistics           | Fleet, driver assignment, stop sequence, cargo and handover reports                                       |
| Registry            | Organization-scoped counterparties, sites, products and packaging types                                   |
| Shared contracts    | Roles, principal claims and the versioned Protobuf contract                                               |

## Data

The Auth database stores organizations, users, sessions, refresh_tokens, auth_challenges and oauth_accounts. A user belongs to one organization, a session to one user, and refresh records to one session. Each company user email is unique across tenants.

Auth creates the organization, ADMIN and company_applications record in one transaction. Platform moderators use separate platform_moderators and moderator_sessions tables. Each decision adds a company_reviews entry. Sign-in requires approval and any required email verification. During refresh I lock the session row, reread the token, consume it and issue its replacement. Reuse of a consumed token revokes the family.

Registry owns `registry_entries`. Only administrators can edit records. A site can refer to a counterparty within the same organization. [Partner links](../prototype/api.md#partner-links) connect a supplier's local counterparty to a seller organization. Auth checks the inviting administrator and resolves both organization names. Registry keeps their names at invitation time, the decision history in `partner_links` and the permitted sites in `partner_link_sites`.

Registry checks the signed caller against both parties and the current link state on each read. Only the selected sites are shared. Revoking a link stops shared operational reads even if the caller keeps the same session. The internal `GetPartnerAccess` RPC gives Inventory and Commerce original party and site IDs for accepted links. Inventory filters conflicts before pagination. Administrators and auditors retain [limited settlement access](../prototype/api.md#settlement-after-revocation) without exposing current site names or addresses. Expired invitations disappear from queries immediately. A replacement invitation marks the old row expired in the same transaction.

[Commerce](../prototype/api.md#commerce) stores contract versions in `commerce_contracts` and orders in `commerce_orders`. Each order belongs to one partner link and site. The service locks the order, checks its version and saves the result and event in `commerce_commands` in one transaction. The unique key in `commerce_receipts` prevents applying a receiving organization's Inventory operation twice. Inventory owns physical balances.

[Logistics](../prototype/api.md#logistics) serializes schedule changes per supplier and stores each plan revision with its command. A reserved order line belongs to one trip until cancellation, failed handover or reconciliation. The driver records quantities by direction. Commerce owns acceptance, and each order event can be matched once. Seller requests recheck the active link through Commerce and return only cargo for the requested order.

[Tracking](../prototype/api.md#tracking) checks the active trip through Logistics on each write and read. Only the assigned driver can start a session and share the next stop. A seller requests a position by partner link and order. Logistics checks the seller, site and cargo before returning the active stop to Tracking. The seller receives a rounded position recorded after sharing began. The BFF repeats authorization on each stream update. GPS never confirms a handover.

[Documents](../prototype/api.md#documents) reads a specific Commerce fulfillment and stores its terms, line, receipts and parties. Each correction requires a fresh decision by the counterparty. Changes to a document leave stock, orders and settlements untouched.

[Notifications](../prototype/api.md#notifications) receives events from transactional outboxes in Commerce, Documents and Tracking. Each producer has its own signing key. Inbox reads check active sites in Registry. Inventory verifies outstanding receipts and Tracking confirms a live approach without returning coordinates to Notifications.

[Reporting](../prototype/api.md#reporting) has no database. Inventory scopes movements to the active partner site and synchronization records to the caller's organization. Settlements synchronizes accepted deliveries before exporting the journal and its control totals under one account lock. Reporting recomputes balances from entries and compares them with those totals. Documents supplies the history visible to the caller. Each service provides its own snapshot, so an audit spanning several services can change during concurrent updates.

[Settlements](../prototype/api.md#settlements) groups entries by partner link, site and contract version. Commerce writes a pointer to each accepted delivery in `commerce_billing_outbox` in the same transaction as the order update. Settlements pulls batches on each statement or posting. A transaction lock serializes account updates. Each unique delivery position in `settlement_entries` records the financial effect and advances the cursor together.

Inventory finds the acceptance and first inspection between the original receipt and the next dispatch. Settlements keeps the inspection evidence in `settlement_inspections` and refreshes unresolved receipts. It rebuilds balances from the journal with integer arithmetic. Transfers and refunds require manual confirmation. No payment provider is connected.

Inventory stores the latest state per owner and item in `inventory_items`. Each successful command appends a versioned snapshot to `inventory_movements` in the same TypeORM transaction. A row lock serializes edits. A separate transaction lock serializes retries by organization and operation ID. A replay must match the author, command, device and observation time. Registry confirms the permitted sites on partner requests. The shop sees only events for that link, with internal warehouse IDs, employee IDs and notes removed from history.

### Synchronization

Single movements and [offline uploads](../prototype/api.md#offline-sync-and-conflict-review) use the same transaction. `inventory_operations` records the first normalized command and result for an organization and operation ID. The server records device observation time, receipt time and posting time separately. Item versions determine ordering. Migration backfills receipts for earlier movements using their posting times.

A conflicting operation stores the observed server state without changing the item. An administrator locks the conflict before adding a decision to `inventory_resolutions`. Reapplying the original command creates a new operation in the same transaction as the decision. A failed version check rolls back both changes. The first receipt and movement history remain intact.

## Decisions

I choose NestJS for the requested TypeScript architecture, TypeORM and PostgreSQL for transactional relational data, bcrypt for passwords, and jsonwebtoken for RS256 signing and verification. I use ConfigService rather than a custom settings service, and class-validator rather than a separate validation framework.

I use Google OAuth for optional sign-in and SMTP for email challenges. PostgreSQL stores hashes of one-time tokens, and Redis holds short-lived OAuth state. Provider tokens are used during the Google exchange. TypeORM applies versioned schema migrations at startup.

## Project context and diagrams

I distinguish the target product from the current executable components. Operators will capture business operations, administrators will manage access and review discrepancies, and auditors will inspect history. Inventory supports individual movements, batch uploads and conflict review. Persistent device queues and partner approval of reconciliation statements remain planned.

![Project context](../diagrams/context.svg)

![Use cases](../diagrams/use-cases.svg)

![Identity component diagram](../diagrams/components.svg)

I keep editable sources and exports in the [diagram directory](../diagrams/README.md). The [inventory walkthrough](../prototype/api.md#inventory) covers handover, returns and balances. The [workspace decision](../decisions/0001-workspace-grpc.md) describes the HTTP and gRPC boundary.
