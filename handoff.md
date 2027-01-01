# Handoff

> **Next AI:** Before starting implementation, summarize the goal, acceptance criteria, progress, next steps and risks. Continue from the resume point on the user's next instruction.

## Goal

- Extend Retcon's container accounting with seller–supplier relationships, a website and a companion app for phones and tablets.
- Each seller can select a supplier, see its delivery contents and track the approaching vehicle. Each supplier sees cargo by recipient across multiple stops and receives used containers back.
- Record returnable and non-returnable packaging separately. Verify the two-shop example, partner isolation, offline retries and conflict review.
- Keep Docker stopped unless the user requests startup. Preserve the diploma focus on offline operations and traceable corrections.
- Every website change must ship in two local workspaces. Keep the real API integration in `frontend/` and mirror the same UI and interactions with synthetic data in `../retcon-frontend-test/frontend/`. The preview must run without Auth, BFF, databases or Docker.
- Registration requires the applicant’s name, contact details, ИП / ТОО / АО and business name. Save applications for Retcon moderators to contact applicants and activate access. See [company activation](docs/architecture/backend-roadmap.md#company-registration-and-activation).

## Decisions

- Record product decisions and suggested implementation choices separately in the [partner plan](docs/future/11-seller-supplier-plan.md).
- Reuse Auth, the BFF and private gRPC. The existing workspace read establishes identity. Partner access requires its own scope.
- Use the same FSD structure in both clients. Keep simulated sessions, fixtures and local mutations in the preview's data layer so the screens stay aligned.

## Completed

- Recorded the product extension, delivery sequence and acceptance criteria FUT-29–32. Partner links have API support. Tracking exposes live location updates through the BFF.
- Inventory has individual movements, QR labels, balances and replay protection. Runtime behavior remains unverified. Auth now accepts company applications and records platform moderator decisions for password and Google registration.
- Commerce stores contract versions, orders and receipt allocations. Orders use one site and integer tiyn. Inventory records physical transfers.
- Settlements records payments, deposit allocations, manual refunds and adjustments per site and contract version. Supplier admins post operations. Both parties can read statements.

## Workspace map

- `docs/future/11-seller-supplier-plan.md` — created, primary workflows, worked example and implementation order.
- `docs/future/` — modified, product scope, accounting rules, architecture, requirements and roadmap.
- `docs/verification.md` — reference, diploma evaluation and baseline checks.
- `services/auth/`, `services/bff/`, `services/shared/contracts/` — reference, identity and workspace RPC.
- `services/registry/`, `services/bff/src/registry/`, `services/bff/src/partner-links/` — stages 1 and 2 of the [backend plan](docs/architecture/backend-roadmap.md).
- `services/inventory/src/`, `services/bff/src/inventory/`, `services/shared/contracts/proto/inventory/` — created, stock operations and partner access. See [API examples](docs/prototype/api.md#inventory).
- `services/.env.example`, `services/scripts/setup-local.mjs`, `services/compose.yaml`, `infra/nginx.conf` — service configuration and routing.
- `services/commerce/src/`, `services/bff/src/commerce/`, `services/shared/contracts/proto/commerce/` — [contracts, orders and receipt allocation](docs/prototype/api.md#commerce).
- `services/inventory/src/sync/`, `services/inventory/src/database/migrations/`, `services/bff/src/inventory/`, `services/shared/contracts/` — [offline uploads and conflict review](docs/prototype/api.md#offline-sync-and-conflict-review). Client persistence remains planned.
- `services/settlements/src/`, `services/bff/src/settlements/` — [settlements API](docs/prototype/api.md#settlements). Commerce exposes delivery history and Inventory supplies inspection evidence.
- `services/logistics/src/`, `services/bff/src/logistics/` — [vehicles, driver assignments, ordered stops and per-order visits](docs/prototype/api.md#logistics).
- `services/tracking/src/`, `services/bff/src/tracking/` — [GPS sessions, trip history and recipient updates](docs/prototype/api.md#tracking).
- `services/documents/src/`, `services/notifications/src/` — [handover records](docs/prototype/api.md#documents) and [partner inbox](docs/prototype/api.md#notifications).
- `services/reporting/src/`, `services/bff/src/reporting/` — [period reports, audit history and synchronization comparison](docs/prototype/api.md#reporting).
- `services/bff/test/workspace.test.mjs` — reference, access and deadline checks.
- `frontend/` — main Next.js client. Follow `frontend/AGENTS.md` for Feature-Sliced Design and the local preview workflow.
- `../retcon-frontend-test/frontend/` — standalone design preview. Preserve its local API client, disabled OAuth and demo login. Run `pnpm dev --hostname 127.0.0.1 --port 3010` in that directory.
- `handoff.md` — created, continuation notes.

## Open issues and risks

- Confirm the return acceptance point, packaging prices, deposit terms, tracking window and device targets. Avoid disclosing other stops through map updates.

## Resume point

- `web-foundation` covers the first two website stages in both workspaces. See [design rules](frontend/DESIGN.md), the public landing page, password registration and review states. Preview data lives in sessionStorage. TypeScript and ESLint passed in both clients. Live Auth and BFF integration remains unverified.

- `maintenance` includes company activation, local configuration upgrades, offline replay checks and settlement after revocation. Build, type checking and lint passed. Live integration and measurements are pending. Keep Docker stopped and skip tests unless requested.

## Next steps

1. Finish the website account flow, including Google company registration, then add the moderator application queue. Mirror all UI changes in the preview.
2. Run the [two-shop procedure](docs/two-shop-acceptance.md) when a live environment is available. Record the synchronization workload and measured outcomes during evaluation.
3. Add the companion app. Verify the two-shop scenario across devices.
