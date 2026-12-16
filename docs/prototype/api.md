# Retcon API walkthrough

All API paths below use the prefix `/api/v1`.

| Method               | Path                  | Result                                                                       |
| -------------------- | --------------------- | ---------------------------------------------------------------------------- |
| POST                 | /auth/register        | Create an organization and its ADMIN                                         |
| POST                 | /auth/login           | Authenticate using email and password                                        |
| POST                 | /auth/refresh         | Rotate a refresh token                                                       |
| POST                 | /auth/logout          | Revoke with a refresh token, or with the session cookie and a trusted Origin |
| POST                 | /auth/logout-all      | Revoke every session for the current user                                    |
| GET                  | /auth/sessions        | List active sessions                                                         |
| DELETE               | /auth/sessions/:id    | Revoke one of the current user's sessions                                    |
| POST                 | /auth/change-password | Update the password and revoke other sessions                                |
| GET / PATCH          | /auth/me              | Read the current profile or change its `displayName`                         |
| GET / POST           | /auth/users           | List or create users in the organization as ADMIN                            |
| GET / PATCH / DELETE | /auth/users/:id       | Read, update or deactivate an organization user as ADMIN                     |

For standalone JWT clients, register or log in and send the returned `accessToken` as a Bearer token. Browser clients send requests with `credentials: 'include'` and use the session cookie. The browser origin belongs in `CORS_ORIGINS`.

```powershell
$base = 'http://localhost:8080/api/v1'
$body = @{
  organizationName = 'Demo company'
  email = 'admin@example.test'
  password = '<replace with a password of at least 12 characters>'
} | ConvertTo-Json
$session = Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Invoke-RestMethod "$base/auth/me" -Headers $headers
```

## Workspace read

After login, call `GET /api/v1/workspace` over Nginx or directly through the local BFF on port 3002. Use the browser session cookie or send the same Bearer header as in the preceding example.

```powershell
Invoke-RestMethod "$base/workspace" -Headers $headers
```

The response contains `user.id`, `user.role`, `organization.id` and `organization.name`. An optional `organizationId` query parameter restricts the lookup to that organization. A different organization returns 403, a missing or revoked session returns 401, an unavailable transport returns 503 and a timed-out request returns 504.

## Registry

Use the same session or Bearer header as for the workspace. Cookie writes require the browser's trusted `Origin`. Auth supplies the organization and role. All three employee roles can read their own organization's records. Only `ADMIN` can create or replace them.

| Path under `/api/v1`        | Fields in addition to `code` and `name`                                      |
| --------------------------- | ---------------------------------------------------------------------------- |
| `/registry/counterparties`  | `partnerRole` is `SELLER`, `SUPPLIER` or `BOTH`                              |
| `/registry/sites`           | `address` and optionally `counterpartyId`. Omit the ID for an internal site. |
| `/registry/products`        | `unit`, for example `bottle`                                                 |
| `/registry/container-types` | `returnPolicy` is `RETURNABLE` or `NON_RETURNABLE`                           |

Use `POST` to create a record. Codes are unique per organization and directory, including archived rows. Use 1–48 ASCII letters, digits, dots, underscores or hyphens, starting with a letter or digit. Codes are stored in uppercase.

```powershell
$shop = Invoke-RestMethod "$base/registry/counterparties" -Headers $headers -Method Post -ContentType 'application/json' -Body '{"code":"SHOP-A","name":"Shop A","partnerRole":"SELLER"}'
$site = @{code='DOCK-A'; name='Shop A receiving'; address='12 Abay Avenue'; counterpartyId=$shop.id} | ConvertTo-Json
Invoke-RestMethod "$base/registry/sites" -Headers $headers -Method Post -ContentType 'application/json' -Body $site
Invoke-RestMethod "$base/registry/sites?search=DOCK&active=true&page=1&limit=20" -Headers $headers
```

`GET /registry/{kind}` returns `items`, `total`, `page` and `limit`. Page numbers start at 1. The default limit is 20 and the maximum is 100. Search matches a literal substring in the code or name. Omit `active` to include archived records.

`GET /registry/{kind}/{id}` returns one record. For `PUT` at the same address send all editable fields, the last observed `version` and the desired `active` flag. Each successful replacement increments the version. Set `active` to false to archive and true to restore. Archive or reassign active sites before archiving their counterparty.

For example, a replacement body for a container type at version 1 is

```json
{
  "code": "CRATE-01",
  "name": "Bottle crate",
  "returnPolicy": "RETURNABLE",
  "version": 1,
  "active": true
}
```

A missing or foreign record returns 404. Duplicate codes, stale versions and incompatible site links return 409. After a timeout, read the record or search by code before repeating a write.

## Email verification, recovery and 2FA

With `AUTH_REQUIRE_EMAIL_VERIFICATION=true`, registration returns `verificationRequired: true` until the email is confirmed. The frontend reads the token from its email link fragment and sends `{ token }` to `POST /auth/email-confirmation`. The user then signs in. To request a new link, send `{ email }` to `POST /auth/email-confirmation/request`.

To change your email, send `{ email, currentPassword }` to `POST /auth/email-confirmation/change`. The password is required for password accounts. The link goes to the new address. Send its `{ token }` to `POST /auth/email-confirmation/change/confirm`, then sign in again.

Password recovery uses `POST /auth/password-recovery/reset` with `{ email }` and `POST /auth/password-recovery/new` with `{ token, password }`. The token comes from the frontend link fragment. Reset invalidates existing sessions.

A user with a verified email enables or disables 2FA with `POST /auth/two-factor` and `{ enabled }`. Send the same request with the emailed six-digit `code` to confirm. If login returns `twoFactorRequired: true`, resubmit the email, password and a fresh code. Codes expire in ten minutes and allow five incorrect attempts.

With reCAPTCHA configured, send the v3 response in the `recaptcha` header. Use action names `register`, `login`, `email_confirmation`, `password_reset` and `new_password` for their corresponding requests.

## Google OAuth

Request `GET /auth/oauth/connect/google` with cookies enabled and navigate to the returned URL. The provider redirects to the backend callback and the backend redirects to `AUTH_FRONTEND_URL/auth/oauth?status=…`. For `signedIn`, read `GET /auth/me` with the cookie. For `twoFactorRequired`, send the email code to `POST /auth/oauth/complete/google` from the same browser. For `verificationRequired`, confirm the email and repeat Google sign-in.

To connect Google to an existing account, sign in first and use `POST /auth/oauth/link/google`. Follow the returned URL in the same browser.
