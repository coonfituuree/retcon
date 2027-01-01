# Retcon web client

Run `corepack pnpm install --frozen-lockfile` and `corepack pnpm dev` from `frontend/`. Open [localhost:3000](http://localhost:3000). The default local setup expects [Auth and the BFF](../docs/architecture/backend.md#local-nodejs) on ports 3001 and 3002.

The public landing page at `/` links to `/auth/login` and `/auth/register`. Registration submits a company application with a legal form, organization name and contact details. Applicants may need to verify their email. Workspace access requires moderator approval. In `/workspace`, administrators can rename the organization and manage staff. Each user can edit their profile, change sign-in settings and revoke sessions.

## Frontend structure

See [the design guide](DESIGN.md) for shared styles and controls. Routes in `src/app` compose widgets and features. The landing page lives in `src/widgets/landing`. The sign-in form in `features/auth/ui` uses React Hook Form. Its Zod schemas and TanStack Query hooks live in `model`, and `api` contains the Auth requests. The workspace combines features with user, organization and session data from `entities`. Shared controls and HTTP transport live in `shared`. Import each slice through its public `index.ts`.

## Configuration

The browser sends the session cookie to Auth and the BFF. Use the same hostname for all three services. Set `AUTH_FRONTEND_URL` to the site origin and include it in `CORS_ORIGINS` in `services/.env`.

Optional settings in `frontend/.env.local` take effect when Next.js starts or builds.

| Variable                         | When to set it                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_API_URL`            | Set to `http://localhost:8080/api/v1` to use the gateway for both services. Outside localhost the default is `/api/v1` on the site origin. |
| `NEXT_PUBLIC_GOOGLE_AUTH`        | Set to `true` after configuring Google OAuth in Auth. Set `AUTH_PUBLIC_URL` to the browser-facing Auth origin used for the callback.       |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | Set the public v3 site key when Auth requires reCAPTCHA. Keep the secret in Auth.                                                          |

Email confirmation, password recovery and login codes require [SMTP settings](../docs/architecture/backend.md#email-google-oauth-and-recaptcha).
