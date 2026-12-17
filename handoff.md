# Handoff

> **Next AI:** Before starting implementation, summarize the goal, acceptance criteria, progress, next steps and risks. Continue from the resume point on the user's next instruction.

## Goal

- Extend Retcon's container accounting with seller–supplier relationships, a website and a companion app for phones and tablets.
- Each seller can select a supplier, see its delivery contents and track the approaching vehicle. Each supplier sees cargo by recipient across multiple stops and receives used containers back.
- Record returnable and non-returnable packaging separately. Verify the two-shop example, partner isolation, offline retries and conflict review.
- Keep Docker stopped unless the user requests startup. Preserve the diploma focus on offline operations and traceable corrections.

## Decisions

- Record product decisions and suggested implementation choices separately in the [partner plan](docs/future/11-seller-supplier-plan.md).
- Reuse Auth, the BFF and private gRPC. The existing workspace read establishes identity. Partner access requires its own scope.

## Completed

- Recorded the product extension, delivery sequence and acceptance criteria FUT-29–32. Partner links have API support. Deliveries and tracking remain planned.
- Validation with Prettier and a local link check passed for the plan and related documentation.

## Workspace map

- `docs/future/11-seller-supplier-plan.md` — created, primary workflows, worked example and implementation order.
- `docs/future/` — modified, product scope, accounting rules, architecture, requirements and roadmap.
- `docs/verification.md` — reference, diploma evaluation and baseline checks.
- `services/auth/`, `services/bff/`, `services/shared/contracts/` — reference, identity and workspace RPC.
- `services/registry/`, `services/bff/src/registry/`, `services/bff/src/partner-links/` — stages 1 and 2 of the [backend plan](docs/architecture/backend-roadmap.md).
- `services/bff/test/workspace.test.mjs` — reference, access and deadline checks.
- `frontend/` — Next.js account screens on `frontend-auth`. Follow `frontend/AGENTS.md` for Feature-Sliced Design. Use `src/features/auth` and `src/widgets/account-workspace` as examples.
- `handoff.md` — created, continuation notes.

## Open issues and risks

- Confirm the return acceptance point, packaging prices, deposit terms, tracking window and device targets. Avoid disclosing other stops through map updates.

## Resume point

- The `partner-links` branch adds invitations, scoped site access and revocation on top of `registry`. See the [API examples](docs/prototype/api.md#partner-links). Build and runtime behavior remain unverified. Keep work on the backend, skip tests and leave Docker stopped.

## Next steps

1. Implement Inventory with serialized returnables, quantity-based non-returnables and movement history. Validate the active link and site before sharing data.
2. Add offline retries and conflict review.
3. Add orders, reconciliation, multi-stop tracking and the companion app. Verify the two-shop scenario across devices.
