# My verification plan

I separate static checks, the gRPC integration check and live API acceptance.

From services I run:

```powershell
pnpm build
pnpm typecheck
pnpm test:grpc
pnpm lint
pnpm format:check
pnpm audit --prod
```

| ID   | My manual scenario                                                                    | Expected outcome                                                                      |
| ---- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| V-01 | Register with valid input, duplicate email and disabled registration                  | One pending application, no session, no duplicates, disabled registration rejected    |
| V-02 | Login with valid, incorrect and inactive credentials                                  | Active users sign in, pending applicants see status, bad credentials fail             |
| V-03 | Call protected API with valid, expired and invalid JWT                                | Valid access or 401                                                                   |
| V-04 | Rotate refresh, reuse old token, attempt concurrent refresh                           | Single-use rotation and family revocation on replay                                   |
| V-05 | Logout and attempt another refresh                                                    | Session cookie, JWT and refresh are denied                                            |
| V-06 | Read own profile                                                                      | Safe active-user data                                                                 |
| V-07 | Create users as ADMIN, OPERATOR and AUDITOR                                           | Only ADMIN succeeds in their organization                                             |
| V-08 | Check settings, health, logs and request IDs                                          | Valid types, dependency readiness and no secret leakage                               |
| V-09 | Follow setup from a clean checkout                                                    | Frozen installation, build and documented startup work                                |
| V-10 | Confirm email and rotate a password through recovery                                  | Tokens are single-use; password reset revokes existing sessions                       |
| V-11 | Enable email 2FA, enter an invalid code, then sign in                                 | A correct unexpired code completes sign-in once                                       |
| V-12 | Open OAuth in one browser, try callback from another, then complete the original flow | Only the original browser can redeem the OAuth state                                  |
| V-13 | Read the profile with a cookie and send a write from an unlisted Origin               | Profile succeeds, the cross-origin write receives 403                                 |
| V-14 | Apply migrations to a fresh database and an existing Auth database                    | Both reach the same schema and the existing account can sign in                       |
| V-15 | Read the workspace through BFF, then request another organization or delay the RPC    | Authorized read succeeds, foreign organization returns 403 and a deadline returns 504 |

For V-01, cover both password and Google registration. Try a tenant ADMIN token on the moderation routes, approval before contact, a repeated decision and two concurrent reviews. Suspend an active organization and confirm its existing cookie and refresh token remain invalid after restoration.

For cross-service acceptance I use the [two-shop procedure](two-shop-acceptance.md). It covers delivery isolation, the return of disputed crates, offline retries and settlement after revocation.

For a live run I record the commit SHA, date, environment, inputs, observed responses and unresolved issues without publishing secrets. Build success does not establish transactional or concurrent behavior. I do not report user interviews, supervisor approval or performance results without their records.

My release tag follows actual acceptance; an unavailable Docker run remains an explicit open check.

## Target-project evaluation

After implementing the business workflow I compare it with B0, an online-only capture scenario without a local queue, and B1, a timestamp last-write-wins model without explicit conflict review. The [comparison endpoint](prototype/api.md#synchronization-comparison) calculates both controls for warehouse transfers and retrieves the actual server records. It does not generate a workload or execute an experiment.

I propose a synthetic dataset of 1,000 assets, three locations and two devices. I run normal delivery, ten repeats of the same operation, competing intentions from one initial state, client restart, and 60 seconds without network. I repeat each profile three times and record commit SHA, CPU/RAM, component versions, input data and network conditions.

I save the original sample list in submission order with each run. I record attempts and connectivity on the client because the server deduplicates retries. I retain the response before and after conflict review. A missing server record requires investigation against the device log. I check device clock offsets before interpreting capture-to-receipt times.

I measure retained intentions, duplicate business effects, identified conflicts, hidden intentions, capture response time and end-to-end reconciliation delay. Correctness targets are zero lost accepted intentions, one effect per valid repeated operation and all deliberately incompatible pairs remaining explainable. Latency thresholds require agreement before the experiment; I do not publish invented measurements.

This plan covers planned requirements FR-08 through FR-12 and NFR-05. The current Auth checks do not establish those results.
