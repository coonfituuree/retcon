<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Retcon frontend

Use Feature-Sliced Design for every new screen. Keep Next.js routes, layouts and providers in `src/app`. Compose screens in `widgets`, user actions in `features`, domain data in `entities`, and reusable primitives in `shared`. Use `ui`, `model` and `api` as needed. Import a slice through its `index.ts` from higher layers and use relative imports inside the slice. Follow `features/auth` for forms and `widgets/account-workspace` for composition.

## Local design preview

For every Retcon web change, update both workspaces in the same task. Keep real Auth and BFF calls in this repository. Mirror screens, styles, navigation and interactions in `../retcon-frontend-test/frontend/` relative to the repository root. Use synthetic data and local actions there so the design can be reviewed without backend services or Docker. Preserve preview-specific adapters and keep fixtures and mock sessions out of the main app. Never copy secrets or build artifacts between workspaces.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
