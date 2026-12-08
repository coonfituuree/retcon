# My Auth API walkthrough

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

## Email verification, recovery and 2FA

With `AUTH_REQUIRE_EMAIL_VERIFICATION=true`, registration returns `verificationRequired: true` until the email is confirmed. The frontend reads the token from its email link fragment and sends `{ token }` to `POST /auth/email-confirmation`. The user then signs in. To request a new link, send `{ email }` to `POST /auth/email-confirmation/request`.

To change your email, send `{ email, currentPassword }` to `POST /auth/email-confirmation/change`. The password is required for password accounts. The link goes to the new address. Send its `{ token }` to `POST /auth/email-confirmation/change/confirm`, then sign in again.

Password recovery uses `POST /auth/password-recovery/reset` with `{ email }` and `POST /auth/password-recovery/new` with `{ token, password }`. The token comes from the frontend link fragment. Reset invalidates existing sessions.

A user with a verified email enables or disables 2FA with `POST /auth/two-factor` and `{ enabled }`. Send the same request with the emailed six-digit `code` to confirm. If login returns `twoFactorRequired: true`, resubmit the email, password and a fresh code. Codes expire in ten minutes and allow five incorrect attempts.

With reCAPTCHA configured, send the v3 response in the `recaptcha` header. Use action names `register`, `login`, `email_confirmation`, `password_reset` and `new_password` for their corresponding requests.

## Google OAuth

Request `GET /auth/oauth/connect/google` with cookies enabled and navigate to the returned URL. The provider redirects to the backend callback and the backend redirects to `AUTH_FRONTEND_URL/auth/oauth?status=…`. For `signedIn`, read `GET /auth/me` with the cookie. For `twoFactorRequired`, send the email code to `POST /auth/oauth/complete/google` from the same browser. For `verificationRequired`, confirm the email and repeat Google sign-in.

To connect Google to an existing account, sign in first and use `POST /auth/oauth/link/google`. Follow the returned URL in the same browser.
