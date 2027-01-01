# Retcon - Returnable Containers

**A reusable-container tracking system with offline operation capture and synchronization conflict resolution.**

The [full future product concept](docs/future/README.md) expands Retcon with container accounting, settlements and deposits, an accountant workspace, deliveries and collections, a live supplier map, and a target microservice architecture using gRPC. It includes user scenarios, data models, acceptance criteria and a phased implementation plan. These are planned capabilities; the implementation status below remains the current baseline.

I am developing Retcon as my individual graduation project. I want warehouse and logistics staff to record how reusable packaging moves between locations, retain the history of each item, and reconcile operations recorded while connectivity is unavailable.

## Project information

| Field                        | Details                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Student and sole contributor | **Бартай Ғалым Рахымжанұлы**                                                                                  |
| My responsibilities          | Research, requirements, architecture, backend, subsequent client implementation, evaluation and documentation |
| Supervisor                   | **Макатов Арстан Кутжанович**                                                                                 |
| Repository                   | [coonfituuree/retcon](https://github.com/coonfituuree/retcon)                                                 |
| Project management           | [Retcon YouTrack](https://coonfituuree.youtrack.cloud/)                                                       |
| Documentation status         | 23 October 2026; [submission checklist](docs/management/submission-checklist.md)                              |

## Problem and target users

Reusable pallets, crates and similar assets circulate between warehouses and partners. An accounting system needs to establish where each item is located and which recorded operations explain that state. Delayed uploads, repeated requests and incompatible observations can make records disagree.

My target users are warehouse operators who register movements, administrators who manage access and investigate discrepancies, and auditors who inspect history. These are product roles; I work on the project alone. I am validating the actual users' processes separately and do not present interview plans as completed interviews.

## Aim and expected outcomes

My aim is to develop and evaluate a system that preserves operation history and produces explainable accounting results despite temporary loss of connectivity and concurrent changes.

I plan to deliver:

- An individually identified container register, locations and movement history.
- A client that records operations locally and uploads them after connectivity returns.
- A synchronization protocol that handles retries and detects incompatible operations.
- An administrator workflow that records how a discrepancy was resolved.
- A runnable application, documented architecture and reproducible evaluation results.

I do not claim measured economic savings, environmental benefits or a new cryptographic algorithm.

## Scope and current development status

The initial milestone covers identity, container accounting, offline capture, synchronization and conflict review. Its original scope deferred financial settlement, route planning, RFID equipment and a production HA platform. The [expanded future scope](docs/future/README.md) now includes settlements, deposits, delivery and collection planning, and a live supplier map. A complete ERP and advanced route optimization remain later possibilities; these plans do not change the current implementation status.

| Area                      | Current status                                                                                                                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity backend          | Implemented: company applications, moderator approval, organization roles, Redis sessions, RS256 JWT, email confirmation, 2FA, password recovery and Google OAuth                                                                                                                          |
| Local backend environment | Prepared: Auth, BFF, Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications, Reporting, PostgreSQL, Redis and Nginx in Docker Compose, configuration examples and CI                                                                                    |
| Workspace API             | Implemented: BFF workspace read through Auth gRPC                                                                                                                                                                                                                                          |
| Registry                  | Organization directories for counterparties, sites, products and packaging. See the [backend plan](docs/architecture/backend-roadmap.md).                                                                                                                                                  |
| Partner links             | [Invitations and access to agreed sites](docs/prototype/api.md#partner-links) for suppliers and sellers.                                                                                                                                                                                   |
| Inventory                 | [Container movements and balances](docs/prototype/api.md#inventory), QR labels, version checks and replay of confirmed operations. [Batch uploads and conflict review](docs/prototype/api.md#offline-sync-and-conflict-review) are available in the API. The client queue remains planned. |
| Commerce                  | [Contracts and orders](docs/prototype/api.md#commerce) with partial deliveries, pickup requests and Inventory receipts.                                                                                                                                                                    |
| Settlements               | [Charges, payments and deposits](docs/prototype/api.md#settlements) by partner, site and contract version.                                                                                                                                                                                 |
| Logistics                 | [Fleet, multi-stop trips and handover reconciliation](docs/prototype/api.md#logistics).                                                                                                                                                                                                    |
| Tracking                  | [GPS sessions, position history and order-specific live updates](docs/prototype/api.md#tracking).                                                                                                                                                                                          |
| Documents                 | [Handover records, supporting photos, corrections and printable copies](docs/prototype/api.md#documents).                                                                                                                                                                                  |
| Notifications             | [Partner inbox, overdue returns, approaching deliveries and disputes](docs/prototype/api.md#notifications).                                                                                                                                                                                |
| Reporting                 | [Container turnover, financial statements, handover history and synchronization comparison](docs/prototype/api.md#reporting).                                                                                                                                                              |
| Web client                | [Next.js workspace](frontend/README.md) with sign-in, profile settings, sessions and staff access                                                                                                                                                                                          |
| Verification              | Static checks and a repeatable gRPC test are available; business experiments remain planned                                                                                                                                                                                                |
| Research and review       | Written analysis and plans are available; interviews and supervisor feedback still require factual records                                                                                                                                                                                 |

“Implemented” describes available source code. It does not mean that every acceptance scenario has passed.

## Architecture and technologies

Nginx routes account requests to Auth and sends workspace, directory, partner, inventory, commerce, settlement, logistics, tracking, document, notification and reporting requests to the BFF. The BFF validates the browser cookie or Bearer JWT through Auth and sends signed requests over private gRPC. Registry stores each organization's directories in a separate PostgreSQL database. Auth owns PostgreSQL identity data and Redis sessions. The [current architecture](docs/architecture/overview.md) shows this path.

I use **NestJS, TypeScript, @nestjs/config, TypeORM, PostgreSQL, Redis, gRPC, Protocol Buffers, express-session, class-validator, class-transformer, bcrypt, jsonwebtoken, Pino, pnpm, Docker Compose and Nginx**. I selected **Next.js** for the client. I document alternatives and tradeoffs in the [technology comparison](docs/research/technology-comparison.md).

## Repository and documentation

```text
retcon/
  frontend/             Next.js sign-in and organization workspace
  infra/                Nginx configuration
  services/
    auth/               Identity HTTP API and workspace gRPC server
    bff/                Workspace, directory, partner, stock, order, settlement, logistics, tracking, document, notification and reporting HTTP API
    registry/           Organization directories, partner links and migrations
    inventory/          Stock, movement history and return obligations
    commerce/           Contracts, orders, handovers and pickups
    settlements/        Payments, deposits, charges and statements
    logistics/          Vehicles, driver assignments, stops and load plans
    documents/          Handover records, revisions and evidence
    reporting/          Period statements, container turnover and audit history
    notifications/      Partner inbox, read receipts and preferences
    tracking/           GPS sessions, trip history and arrival updates
    shared/contracts/   Identity types and Protobuf contracts
    shared/platform/    Configuration, security, HTTP and logging
    scripts/            Local setup and healthcheck
    compose.yaml
  docs/
    research/           Relevance, literature and comparisons
    architecture/       Current architecture and backend runbook
    decisions/          Architectural decisions
    diagrams/           Editable diagrams and SVG exports
    prototype/          API interaction examples
    management/         Work process, risks, review and submission checklist
  .github/              CI and contribution templates
```

| Material                                                        | Contents                                                                                                                                 |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [Proposal](docs/proposal.md)                                    | Problem, users, aim, objectives, outcomes and boundaries                                                                                 |
| [Relevance](docs/research/relevance.md)                         | Evidence, assumptions and the user-research plan                                                                                         |
| [Literature review](docs/research/literature-review.md)         | Twelve sources including eight scientific publications, limitations and design implications                                              |
| [Existing systems](docs/research/system-comparison.md)          | Four relevant systems compared against eight consistent criteria                                                                         |
| [Technology comparison](docs/research/technology-comparison.md) | Three technical decisions with three alternatives each                                                                                   |
| [Requirements](docs/requirements.md)                            | Project goals, current Identity acceptance criteria and priorities                                                                       |
| [Architecture](docs/architecture/overview.md)                   | Context, use cases, executable components and data ownership                                                                             |
| [Architectural decisions](docs/decisions/README.md)             | Reasons and consequences of current implementation choices                                                                               |
| [API prototype](docs/prototype/api.md)                          | Auth, workspace, directory, partner, inventory, commerce, settlement, logistics, tracking, document, notification and reporting requests |
| [Verification](docs/verification.md)                            | Current checks and the evaluation plan                                                                                                   |
| [Project management](docs/management/project-plan.md)           | Ownership, issue workflow, milestones and dependencies                                                                                   |
| [Risks and review](docs/management/risks-and-review.md)         | Risks, supervisor feedback and remaining evidence                                                                                        |
| [Submission checklist](docs/management/submission-checklist.md) | Mapping to the supplied 24 October requirements                                                                                          |

## Setup and execution

I use Node.js **>=22.14**, pnpm **10.34.x** and a running Docker installation with Compose v2. From the repository root:

```powershell
cd services
pnpm install --frozen-lockfile
pnpm setup:local
pnpm up
```

Setup fills missing settings from the template and generates local credentials and RSA keys. See [configuration](docs/architecture/backend.md) for upgrades and backups. The current stack starts Auth, BFF, Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications, Reporting, PostgreSQL, Redis and Nginx. Re-run pnpm setup:local when upgrading an existing checkout.

- API: http://localhost:8080/api/v1
- Gateway health: http://localhost:8080/health
- Logs: `docker compose logs -f auth`
- Stop: `pnpm down` (the database volume is preserved)

Before the first [registration](docs/prototype/api.md#company-registration), [provision a platform moderator](docs/architecture/backend.md#platform-moderators). New companies need contact and approval before sign-in. Use the API walkthrough while the web form awaits the new fields.

For local Node.js development I use `pnpm infra:up` and `pnpm dev` instead of `pnpm up`. Auth then listens on port 3001 and BFF on port 3002. Workspace, Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents, Notifications and Reporting gRPC listen on loopback ports 50051, 50052, 50053, 50054, 50055, 50056, 50057, 50058, 50059 and 50060 respectively. Auth Swagger is available at http://localhost:3001/docs. Full Compose does not expose Swagger. The [backend runbook](docs/architecture/backend.md) describes configuration and operational limits.

## Checks and evaluation

From services:

```powershell
pnpm build
pnpm typecheck
pnpm test:grpc
pnpm lint
pnpm format:check
pnpm audit --prod
```

The gRPC check verifies the BFF route, organization isolation and deadlines. I describe live Auth scenarios and the future project evaluation in the [verification plan](docs/verification.md).

Compose is a development environment. Auth, Registry, Inventory, Commerce, Settlements, Logistics, Tracking, Documents and Notifications apply TypeORM migrations on startup. Production requires TLS, backups and an operational recovery procedure. Revoking a session invalidates its cookie, access JWT and refresh family.

I use YouTrack issue references in commits and task branches. Repository-wide fixes and refactors go through the [`maintenance` branch](CONTRIBUTING.md#repository-wide-maintenance). I record actual review outcomes. Repository availability, documentation presence and a submission tag do not establish completed interviews, approved deliverables or passed experiments.
