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

- Recorded the product extension, delivery sequence and acceptance criteria FUT-29–32. The new features are planned.
- Validation with Prettier and a local link check passed for the plan and related documentation.

## Workspace map

- `docs/future/11-seller-supplier-plan.md` — created, primary workflows, worked example and implementation order.
- `docs/future/` — modified, product scope, accounting rules, architecture, requirements and roadmap.
- `docs/verification.md` — reference, diploma evaluation and baseline checks.
- `services/auth/`, `services/bff/`, `services/shared/contracts/` — reference, identity and workspace RPC.
- `services/registry/`, `services/bff/src/registry/` — stage 1 of the [backend plan](docs/architecture/backend-roadmap.md).
- `services/bff/test/workspace.test.mjs` — reference, access and deadline checks.
- `frontend/` — Next.js account screens on `frontend-auth`. Follow `frontend/AGENTS.md` for Feature-Sliced Design. Use `src/features/auth` and `src/widgets/account-workspace` as examples.
- `handoff.md` — created, continuation notes.

## Open issues and risks

- Confirm the return acceptance point, packaging prices, deposit terms, tracking window and device targets. Avoid disclosing other stops through map updates.

## Resume point

- The `registry` branch adds organization directories and their HTTP and gRPC APIs. Build and runtime behavior remain unverified. Keep work on the backend, skip tests and leave Docker stopped.

## Next steps

1. Add invitations, acceptance, site permissions and revocation. Creating a counterparty alone must grant no access.
2. Implement Inventory and offline conflict review.
3. Add orders, reconciliation, multi-stop tracking and the companion app. Verify the two-shop scenario across devices.
