# Retcon API walkthrough

All API paths below use the prefix `/api/v1`.

| Method               | Path                  | Result                                                                       |
| -------------------- | --------------------- | ---------------------------------------------------------------------------- |
| POST                 | /auth/register        | Submit a company application                                                 |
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

## Company registration

Send the applicant's name, international phone number, business name and legal form (`ИП`, `ТОО` or `АО`). Auth creates the inactive organization, its first ADMIN and the application together. The application ID is the organization ID.

```powershell
$base = 'http://localhost:8080/api/v1'
$credentials = @{
  email = 'admin@example.test'
  password = '<replace with a password of at least 12 characters>'
}
$body = $credentials + @{
  organizationName = 'Demo company'
  legalForm = 'ТОО'
  name = 'Demo applicant'
  phone = '+77000000000'
}
$application = Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json; charset=utf-8' -Body ($body | ConvertTo-Json)
```

HTTP 202 returns `applicationId`, `status: PENDING` and `verificationRequired`. Confirm the email if requested. A valid password login while the company is inactive returns its status without tokens or a new session. After approval, sign in separately.

```powershell
$session = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body ($credentials | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Invoke-RestMethod "$base/auth/me" -Headers $headers
```

Browser clients use `credentials: 'include'` and the session cookie. List the browser origin in `CORS_ORIGINS`.

## Company moderation

[Provision a moderator](../architecture/backend.md#platform-moderators). Use the following paths under `/auth/moderation`. The platform session is separate from all company roles.

1. Send `{ email, password }` to `POST /login`. Send the returned `accessToken` as a Bearer token for up to one hour. Use the `login` action if reCAPTCHA is enabled.
2. Open `GET /applications?status=PENDING&page=1&limit=20`. Optional filters include `legalForm` and `search` for the current or submitted company name. The maximum page size is 100.
3. Read `GET /applications/:id` for the original contact details, verification state, version and decision history. Contact the applicant by phone or email outside Retcon.
4. Send each decision to `POST /applications/:id/reviews`. End the session with `POST /logout` (204).

For example, record a phone call and then approve the company in a second request. Keep personal details out of notes.

```json
{
  "operationId": "0ea01413-d279-490c-b7fd-ae2005815931",
  "version": 1,
  "action": "CONTACT",
  "channel": "PHONE",
  "note": "Confirmed company details with the applicant."
}
```

```json
{
  "operationId": "201ecddd-81e2-46d5-ab74-e5417d74507d",
  "version": 2,
  "action": "APPROVE"
}
```

| Action  | From                 | To        |
| ------- | -------------------- | --------- |
| CONTACT | PENDING              | CONTACTED |
| APPROVE | CONTACTED            | ACTIVE    |
| REJECT  | PENDING or CONTACTED | REJECTED  |
| REOPEN  | REJECTED             | PENDING   |
| SUSPEND | ACTIVE               | SUSPENDED |
| RESTORE | SUSPENDED            | ACTIVE    |

Only `CONTACT` takes a channel (`PHONE` or `EMAIL`). Every action except `APPROVE` needs a note. Approval requires an active applicant and any required email verification. A moderator whose email matches the applicant's must defer to another moderator.

Send the current version and a fresh UUID for each decision. An identical retry by the same moderator returns the stored event. A stale version, inconsistent retry or invalid transition returns 409. Reload the application before changing the decision. Reopen rejected applications to reuse the same email. Restoring a suspended company requires a fresh login for each employee.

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
$dock = Invoke-RestMethod "$base/registry/sites" -Headers $headers -Method Post -ContentType 'application/json' -Body $site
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

## Partner links

The seller shares its organization ID from `GET /workspace`. The supplier chooses a local `SELLER` or `BOTH` counterparty and 1–50 of its active sites. A directory record alone grants no access.

Use two administrator sessions. In this example `$headers`, `$shop` and `$dock` come from the supplier example above. Set `$sellerHeaders` with the seller's own access token.

```powershell
$sellerHeaders = @{ Authorization = "Bearer $sellerAccessToken" }
$seller = Invoke-RestMethod "$base/workspace" -Headers $sellerHeaders
$body = @{
  sellerId = $seller.organization.id
  counterpartyId = $shop.id
  siteIds = @($dock.id)
} | ConvertTo-Json
$link = Invoke-RestMethod "$base/partner-links" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
$url = "$base/partner-links/$($link.id)"
Invoke-RestMethod "$base/partner-links?side=SELLER&state=PENDING" -Headers $sellerHeaders
Invoke-RestMethod $url -Headers $sellerHeaders
Invoke-RestMethod "$url/accept" -Method Post -Headers $sellerHeaders
Invoke-RestMethod "$base/partner-links?side=SELLER" -Headers $sellerHeaders
Invoke-RestMethod "$url/sites/$($dock.id)" -Headers $sellerHeaders
```

| Method and path                                 | Access and result                                                                                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /partner-links`                           | Supplier admin. Creates a seven-day invitation. Only one pending or active link per supplier and seller pair and per local counterparty.                                    |
| `GET /partner-links`                            | Lists active links for the caller. Filter by the caller's `side` (`SELLER` or `SUPPLIER`). Use `page` and `limit` as for Registry. Only admins can request `state=PENDING`. |
| `GET /partner-links/{id}`                       | Returns `link` and `sites`. Pending invitations show admins site names and IDs. Active links also show addresses to employees of both parties.                              |
| `GET /partner-links/{id}/sites/{siteId}`        | Requires an active link and a selected site. Returns the same structure with one site.                                                                                      |
| `POST /partner-links/{id}/accept` or `/decline` | Seller admin decides a pending invitation.                                                                                                                                  |
| `POST /partner-links/{id}/revoke`               | Supplier admin cancels an invitation. Either admin can end an active link.                                                                                                  |

`expiresAt` applies to the invitation only. Accepted links stay active until revoked. Select a supplier by using its link ID on each request. An unrelated organization, a closed link or an out-of-scope site returns 404. A conflicting decision or duplicate invitation returns 409. Site edits also return 409 while an invitation or active link covers the site. To change the agreed scope, revoke the link and issue a new invitation. Other Registry routes remain private to the caller's organization.

To finish the example, either administrator can send `Invoke-RestMethod "$url/revoke" -Method Post -Headers $sellerHeaders`. A new read at `$url` then returns 404 with the same credentials.

## Inventory

Use an active link from the preceding example. The supplier needs an internal site (no `counterpartyId`) and a container type. Employees with `ADMIN` or `OPERATOR` may record movements. Auditors have read access.

Send one command to `POST /inventory/movements`. Every command includes an `action` and a new UUID `operationId`. After registration include the `itemId` and the last observed `version`. The response contains the movement and its resulting `item`. A retry by the same user with the same fields returns the original result while access remains valid. Reusing a key with different fields, sending an old version or attempting an invalid transition returns 409.

| Action                | Additional fields                   | Effect                                                                                                                                   |
| --------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| REGISTER              | `typeId`, `siteId`, `quantity`      | Start at version 1 in an internal warehouse. Use 1 for a returnable and 1–1,000,000 for a non-returnable lot. Each lot moves as a whole. |
| TRANSFER              | `siteId`                            | Move unreserved stock to another internal site.                                                                                          |
| RESERVE / RELEASE     | `linkId`, `siteId` for reserve only | Hold serviceable stock for one linked destination or release it.                                                                         |
| DISPATCH              | `linkId`, `siteId`                  | Send stock to the agreed site. A reservation must match.                                                                                 |
| CANCEL_DISPATCH       | `siteId`, `reason`                  | Restore an unreceived shipment to an internal site.                                                                                      |
| RECEIVE               | `linkId`                            | The seller accepts delivery. Only returnables create a debt.                                                                             |
| HAND_OVER             | `linkId`                            | The seller hands a returnable back. The debt remains open in transit.                                                                    |
| RECORD_PICKUP         | `reason`                            | Supplier admin records a physical pickup when the seller cannot submit it, including after revocation.                                   |
| DISPUTE               | `reason`                            | Flag a return in transit without reducing the debt.                                                                                      |
| ACCEPT_RETURN         | `siteId`                            | Supplier accepts the item into quarantine at an internal site and clears its debt and dispute.                                           |
| INSPECT               | `condition`                         | Set an unreserved warehouse item's condition to `READY` or `DAMAGED`.                                                                    |
| REPORT_LOSS / RECOVER | `reason`                            | Retain the last location and debt. Only admins may recover lost items.                                                                   |
| WRITE_OFF             | `reason`                            | Supplier admin retires damaged warehouse stock. History remains available.                                                               |

For a crate, use the supplier's internal site and returnable type IDs as `$warehouseId` and `$typeId`. Keep `$link` active during the exchange.

```powershell
function Send-InventoryMovement($authHeaders, $command) {
  $command.operationId = [guid]::NewGuid().ToString()
  Invoke-RestMethod "$base/inventory/movements" -Headers $authHeaders -Method Post -ContentType 'application/json' -Body ($command | ConvertTo-Json)
}
$crate = Send-InventoryMovement $headers @{action='REGISTER'; siteId=$warehouseId; typeId=$typeId; quantity=1}
$id = $crate.item.id
$sent = Send-InventoryMovement $headers @{action='DISPATCH'; itemId=$id; version=1; linkId=$link.id; siteId=$dock.id}
$received = Send-InventoryMovement $sellerHeaders @{action='RECEIVE'; itemId=$id; version=2; linkId=$link.id}
Invoke-RestMethod "$base/inventory/balances?linkId=$($link.id)" -Headers $sellerHeaders
$pickup = Send-InventoryMovement $sellerHeaders @{action='HAND_OVER'; itemId=$id; version=3; linkId=$link.id}
$return = Send-InventoryMovement $headers @{action='ACCEPT_RETURN'; itemId=$id; version=4; siteId=$warehouseId}
Invoke-RestMethod "$base/inventory/movements?itemId=$id" -Headers $headers
```

For actual retries retain the command including its generated UUID. The example helper creates a new operation on each call.

- `GET /inventory/items/{id}` returns the current state. Append `/qr` to download an SVG containing the item UUID. Scanning supplies the ID. Reading the record still requires authentication.
- `GET /inventory/items`, `GET /inventory/movements` and `GET /inventory/balances` accept `itemId`, `typeId`, `siteId`, `linkId`, `page` and `limit`. History lists the newest event first.
- Omit `linkId` for the caller's own stock. A seller supplies an active `linkId` for all partner reads, including QR labels. After supplier acceptance the item leaves the seller's current list and its shared history remains under the active link.
- Balances separate location, holder, type, return policy, condition and lifecycle. For transit the site identifies the shop. Lost and written-off rows retain recorded quantities. Use `available` for dispatch and `outstanding` for returns. Disputed quantities are part of the outstanding balance.

## Offline sync and conflict review

Send `POST /api/v1/inventory/sync` after reconnecting. Use the current employee session. Keep a stable device UUID and assign a different operation UUID to each intention at capture time. Preserve both IDs, the original command and `observedAt` across retries. The server compares observation times as UTC instants at millisecond precision. Changing the device or time, or switching between an offline observation and a direct movement with the same operation ID, counts as ID reuse. The device ID identifies the source of an observation and grants no permissions.

```json
{
  "deviceId": "149775db-6177-4c69-9980-9c2b08d2c224",
  "operations": [
    {
      "observedAt": "2026-12-23T09:00:00+05:00",
      "command": {
        "operationId": "74aa4dbe-56e8-4175-b61d-2ad1489380d8",
        "action": "TRANSFER",
        "itemId": "43f7e205-90ab-45a6-93a8-9456c25b4702",
        "version": 7,
        "siteId": "c1765478-3f41-4bd6-aed8-5beed8adb6f3"
      }
    }
  ]
}
```

Use 1–20 observations with an explicit time zone. The BFF validates the request before forwarding it. A malformed body returns 400. Sign in again after 401. Inventory processes valid batches in array order, with one transaction per command. Read each entry of `results` even when HTTP returns 200.

| Status     | Client action                                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPLIED`  | Store the movement and resulting version. A repeated command returns the original result.                                                          |
| `CONFLICT` | Keep the conflict ID. An incompatible version or state needs review.                                                                               |
| `REJECTED` | Inspect `reasonCode`. Use a new ID for a corrected intention. An ID reused with another payload or author yields `ID_REUSED`.                      |
| `RETRY`    | Keep the command queued. Retry `UNAVAILABLE` later. For `PREVIOUS_FAILED`, reconcile the earlier step on that item before sending higher versions. |

If a response is lost, use `GET /inventory/operations/{operationId}` or resend the original batch under the same account. Operators can query their own receipts. Administrators and auditors can query receipts in their organization. Missing records and inaccessible results return 404. Validation and permission errors can occur before a receipt is created. A single `POST /inventory/movements` still returns 409 for a state or version conflict. Look up its operation ID to get the conflict ID.

### Reviewing two offline transfers

If two operators submit different transfers from version 7, the first valid transfer advances the item to version 8. The second returns `STALE_VERSION` with the actual version and a conflict ID. Its original command remains available.

1. An administrator or auditor lists `GET /inventory/conflicts?state=OPEN&page=1&limit=20`. Filter by `itemId` or use `state=RESOLVED` for reviewed cases.
2. Read `GET /inventory/conflicts/{conflictId}` for the command, actor, timestamps, state at the conflict and any decision. Read the current item separately before reapplying.
3. As an administrator, send `POST /inventory/conflicts/{conflictId}/resolve` with one of the following bodies.

```json
{
  "decision": "DISMISS",
  "reason": "Warehouse staff confirmed the first transfer."
}
```

```json
{
  "decision": "REAPPLY",
  "reviewedVersion": 8,
  "reason": "The crate was moved again after receipt."
}
```

Each conflict with a link ID requires that active link for list totals, details, operation lookup, dismissal and reapplication. Revocation hides these cases without deleting the original record. Warehouse-only conflicts are independent.

Reapplication checks the current permissions, version and movement rules. Success records a new movement under `appliedOperationId`. A failed attempt leaves the case open. The original receipt remains `CONFLICT`. Repeating the same decision as the same administrator returns the saved decision. A different decision returns 409.

## Commerce

Use `/commerce/links/{linkId}` as the base path under `/api/v1`. Both organizations need an active link. Auditors can read. Admins and operators can place orders for a shared site. Replace the example IDs with your own.

The supplier admin publishes terms with `POST /contracts`. Use `expectedVersion: 0` for the first publication. Subsequent publications require the latest version and replace the full catalog. Amounts are integer tiyn (KZT). Only returnable containers require `depositMinor` and `returnDays`. Omit both fields for other entries.

```json
{
  "operationId": "86af9d11-7a27-4884-a2a9-905184578791",
  "expectedVersion": 0,
  "terms": "Return reusable crates to the supplier within 14 days of receipt.",
  "catalog": [
    {
      "entryId": "b2550b83-02ca-4c99-ae28-291a831a8a74",
      "kind": "products",
      "unitPriceMinor": 85000
    },
    {
      "entryId": "30003fab-b585-484b-a857-20f6bd579cae",
      "kind": "container-types",
      "unitPriceMinor": 0,
      "returnDays": 14,
      "depositMinor": 100000
    }
  ]
}
```

Read the latest terms with `GET /contracts` or a specific publication with `GET /contracts?version=1`. Send `POST /orders` against the latest version. An order keeps that version, even after a new publication. A pickup can be a separate order containing only `PICKUP` lines for returnable packaging. Catalogs and orders each allow up to 40 entries.

```json
{
  "operationId": "816f6040-28a7-445e-82c0-76c17947075c",
  "siteId": "3a395aa9-ee2c-4010-9c98-a0606c7e878d",
  "contractVersion": 1,
  "windowStart": "2027-01-15T09:00:00+05:00",
  "windowEnd": "2027-01-15T11:00:00+05:00",
  "lines": [
    {
      "entryId": "b2550b83-02ca-4c99-ae28-291a831a8a74",
      "direction": "DELIVERY",
      "quantity": 24
    },
    {
      "entryId": "30003fab-b585-484b-a857-20f6bd579cae",
      "direction": "DELIVERY",
      "quantity": 2
    },
    {
      "entryId": "30003fab-b585-484b-a857-20f6bd579cae",
      "direction": "PICKUP",
      "quantity": 1
    }
  ]
}
```

Use the returned `orderId` for `POST /orders/{orderId}/actions`. Each action needs a fresh UUID `operationId` and the order's current `version`. The supplier confirms the request first.

```json
{
  "operationId": "01044a70-cc9c-431d-a2bf-0db68c8c28f5",
  "version": 1,
  "action": "CONFIRM"
}
```

| Action                  | Additional fields and permissions                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `FULFILL` for goods     | The seller sends the product `lineId` and a positive integer `quantity`. Accepting 18 of 24 leaves 6 open.                                                   |
| `FULFILL` for packaging | Send `lineId` and `receiptIds` with 1–100 Inventory operation UUIDs. The seller links `RECEIVE` for delivery. The supplier links `ACCEPT_RETURN` for pickup. |
| `CANCEL`                | Include a `reason`. The seller can withdraw its own pending request. The supplier can cancel any open order. Recorded handovers remain in history.           |

Only matching receipts recorded from confirmation onward count. Each receipt applies once, in full. The return deadline starts at the Inventory receipt time and uses 24-hour days. Orders move from `REQUESTED` to `CONFIRMED`, then `PARTIAL` or `COMPLETED`. Completed and cancelled orders are closed. Orders do not automatically reserve stock or charge deposits.

Use `GET /orders` with optional `siteId` and `state`, `GET /orders/{orderId}` for details and `GET /orders/{orderId}/events` for history. Lists accept `page` and `limit` (defaults 1 and 20, maximum 100 rows).

Retry an uncertain write with the same user, operation ID and payload to recover the saved response. A reused key with different data, stale version, duplicate receipt or excessive quantity returns 409. A forbidden action returns 403. Unavailable partner data returns 404.

## Settlements

Use `/settlements/links/{linkId}/sites/{siteId}/contracts/{contractVersion}` under `/api/v1`. Both partners can read an active shared site. Only the supplier's ADMIN can record financial actions. Values ending in `Minor` are integer strings in tiyn. For example, `"100000"` represents 1,000 KZT.

### Read a statement

`GET /statement?view=CHARGES&page=1&limit=20` returns totals for the full account and one page of details. The default view is `ENTRIES`. The maximum page size is 100.

| View       | Contents                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `ENTRIES`  | Newest postings first. Deliveries include the Commerce operation, order, line, quantity and price.                             |
| `CHARGES`  | Original amount, adjustments, paid amount and balance by charge ID. Products, packaging and compensation have separate totals. |
| `PAYMENTS` | Payment IDs, references, purposes and available advances.                                                                      |
| `DEPOSITS` | Order, line, container type, receipt, item, due date, inspection or loss evidence and balances per returnable container.       |

Settlements imports each confirmed delivery portion from Commerce at the order's price when reading or posting. Only delivery receipts linked through `FULFILL` enter this account. Inventory acceptance ends the physical obligation even if the pickup order is still open. The first warehouse inspection releases a serviceable container's deposit. Quarantine, damage and loss keep funds on hold. `depositBalanceMinor` equals the allocated deposits still secured, held or refundable. Unallocated advances appear separately.

### Record a payment

Send `POST /entries` with a new UUID for each operation. Replace sample target IDs with IDs from the statement. This payment applies 1,000 KZT to a charge and leaves 200 KZT available.

```json
{
  "operationId": "caba0112-3f28-4c75-8edd-1bdced7b3060",
  "action": "PAYMENT",
  "reference": "bank-in-2026-0042",
  "purpose": "CHARGE",
  "amountMinor": "120000",
  "allocations": [
    {
      "targetId": "6974db30-d216-4396-b8f9-258689c64c68",
      "amountMinor": "100000"
    }
  ]
}
```

Use `purpose: "DEPOSIT"` with receipt IDs to fund individual deposits. Omit allocations to record an advance. Each list accepts up to 100 distinct targets. A charge can receive several payments.

| Action         | Fields in addition to `operationId` and `action`                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ALLOCATE`     | Supply the original `paymentId` and `allocations` of the same purpose.                                                                                |
| `REFUND`       | Supply a transfer `reference` and `allocations` against released receipt IDs.                                                                         |
| `COMPENSATION` | Use a damaged or lost receipt as `targetId`. Include the approved `amountMinor` and `reason`. Only one compensation charge can be posted per receipt. |
| `OFFSET`       | Apply held funds to that receipt's compensation. Include the receipt `targetId`, `amountMinor` and agreement in `reason`.                             |
| `RELEASE`      | Release the remaining deposit after a damage decision with receipt `targetId` and `reason`.                                                           |
| `ADJUST`       | Supply a charge `targetId`, signed `amountMinor` and `reason`. The unpaid balance must stay nonnegative.                                              |

### Record a refund

After a confirmed transfer, record the amount returned. This endpoint does not send money.

```json
{
  "operationId": "5a95b01b-637b-4ec3-8929-32a166c6de83",
  "action": "REFUND",
  "reference": "bank-out-2026-0017",
  "allocations": [
    {
      "targetId": "a0397ebc-ed18-4aac-b97e-b0c6ab489dd5",
      "amountMinor": "100000"
    }
  ]
}
```

After a timeout, retry the identical request as the same user. Reusing an operation ID with changed details, reusing a transfer reference for the same supplier or exceeding a balance returns 409. Invalid fields return 400, unauthorized postings return 403 and unavailable accounts or targets return 404.

### Settlement after revocation

Keep the original link, site and contract version. The statement returns `linkState` as `ACTIVE` or `REVOKED`. After revocation, only ADMIN and AUDITOR on the two original sides can read existing accounts and their period statements. The account must have postings or confirmed deliveries. A withdrawn invitation never qualifies.

Only the supplier ADMIN may post. Allocate existing advances, refund released deposits or record a payment fully applied to existing charges. Positive adjustments and new advances are blocked. Damage and loss still require Inventory evidence. The supplier records physical returns with `RECORD_PICKUP`, `ACCEPT_RETURN` and `INSPECT`. Use the original item IDs. Shared inventory, partner orders, documents, tracking and notices remain closed.

After the money is returned outside Retcon, record an unused advance with `POST /entries` on the revoked account. Use the original payment ID from the PAYMENTS view, a new operation ID and a unique bank reference.

```json
{
  "action": "REFUND_ADVANCE",
  "operationId": "b8eb3972-4653-4a46-9b91-98599c8b43ff",
  "paymentId": "12bf351e-23b5-4026-bbbf-75b1c064ed56",
  "reference": "bank-out-0043",
  "amountMinor": "1000"
}
```

The ledger derives the purpose from the payment and limits the refund to its available balance. Use `REFUND` for funds already allocated to a released deposit.

## Logistics

Use `/api/v1/logistics` with an Auth session. The supplier ADMIN dispatches trips. An active OPERATOR or ADMIN can drive. Operators see only their assigned published trips. Auditors can read fleet, trip and event history. Use a fresh UUID `operationId` for each write. Retry an uncertain write with the same actor and payload.

### Plan a visit

Register a vehicle with `POST /vehicles`. To update it, include its `vehicleId` and current `version`. Changes are locked while the vehicle is scheduled or in use.

```json
{
  "operationId": "119eaf17-64e2-4166-a10d-0f73e8ce3550",
  "plate": "123ABC02",
  "capacityGrams": 1500000,
  "capacityCm3": 9000000,
  "active": true
}
```

Create a draft with `POST /trips`. Replace the sample IDs with an active employee, vehicle and confirmed Commerce lines. Each stop combines lines for one partner and address. Use the order's `DELIVERY` and `PICKUP` lines for a combined visit.

```json
{
  "operationId": "11591f03-923c-4f31-8d86-f6666012e0b6",
  "vehicleId": "54fd6b64-ac89-49b3-aa0b-40c3e822bb07",
  "driverId": "a7721be4-a9f3-419e-b034-484069199615",
  "startsAt": "2027-01-15T08:00:00+05:00",
  "endsAt": "2027-01-15T13:00:00+05:00",
  "stops": [
    {
      "linkId": "4ae889b3-e393-4188-a966-5cd0ad467199",
      "scheduledAt": "2027-01-15T09:30:00+05:00",
      "cargo": [
        {
          "orderId": "d317ed99-f92e-4f88-b038-d41ae6388dba",
          "lineId": "5d30fd02-bad7-49fe-9dff-679504dbdce1",
          "planned": 24,
          "unitGrams": 1100,
          "unitCm3": 1400
        }
      ]
    }
  ]
}
```

Order up to 20 stops chronologically inside the trip and order windows. Each trip allows 20 orders and 100 distinct lines. To change the plan before loading, resubmit the full plan with `tripId`, `version` and `reason`. Use the new stop IDs. Payloads show weight and volume at departure and after each stop. Missing measurements set `complete` to false. Known overloads block planning. A short delivery keeps the remainder aboard.

### Execute and reconcile

Send `POST /trips/{tripId}/actions` with `operationId`, current trip `version` and `action`. Each accepted action increments the version.

| Action      | Caller and additional fields                                                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PLAN`      | ADMIN reserves the vehicle, driver and order lines.                                                                                                         |
| `LOAD`      | Assigned driver supplies `quantities` with one `{lineId, quantity}` per outbound line. For a pickup-only trip use an empty list.                            |
| `DEPART`    | Assigned driver starts the trip after loading.                                                                                                              |
| `ARRIVE`    | Assigned driver supplies the next `stopId`.                                                                                                                 |
| `REPORT`    | Assigned driver submits `stopId` and `quantities` for every line there. Use zero for a failed handover. Any short load or handover requires `reason`.       |
| `FINISH`    | Assigned driver closes the trip after reporting all stops.                                                                                                  |
| `CANCEL`    | ADMIN supplies a `reason`. Previous reports remain visible.                                                                                                 |
| `RECONCILE` | ADMIN supplies `stopId` and `acceptances` with `{orderId, version}` from Commerce `FULFILL` events after departure. A short confirmation requires `reason`. |

Inventory and Commerce confirmation remain separate from driver reports. Reconciliation can follow trip completion. A positive report reserves its order line until reconciliation. An acceptance counts once. A mismatch, stale version, overlapping assignment or duplicate reservation returns 409.

Use `GET /vehicles`, `GET /trips?state=PLANNED`, `GET /trips/{tripId}` and `GET /trips/{tripId}/events` for dispatch. The seller uses `GET /links/{linkId}/orders/{orderId}/visits` to see just that order's cargo, vehicle plate, scheduled time and stop outcome. Lists of vehicles, trips and visits support `page` and `limit` (default 20, maximum 100).

## Tracking

Use the authenticated BFF under `/api/v1/tracking`. Replace the sample IDs and dates with current values. Tracking requires an `IN_TRANSIT` trip in [Logistics](#logistics).

### Start and share a trip

After `DEPART`, the assigned driver sends `POST /trips/{tripId}/session`. Generate a device UUID once per installation.

```json
{
  "action": "START",
  "operationId": "a1b43248-5dc0-4618-8df3-f587ad3e6a23",
  "deviceId": "ca2fac42-ef6e-4b14-b18f-ba49b43d3bf9"
}
```

Save the returned `sessionId`, `version`, `startedAt` and `expiresAt`. A trip accepts one active device for up to 24 hours. The supplier can follow the trip immediately. To share the approach with the next recipient before `ARRIVE`, send another request to the same endpoint.

```json
{
  "action": "SHARE",
  "operationId": "cb2ff4d5-08fa-4853-8e69-eb096881bcd5",
  "deviceId": "ca2fac42-ef6e-4b14-b18f-ba49b43d3bf9",
  "sessionId": "be1216d5-1edf-4297-93c2-4189e715c14e",
  "version": 1,
  "stopId": "ef0b0b23-82bf-40c2-871a-dd6ef8bb3a7c",
  "estimatedArrivalAt": "2026-12-29T10:15:00+05:00"
}
```

Each change increments the session version independently of Logistics. Use the latest version and a fresh operation UUID. Retry an unchanged command with its original UUID to recover its original response. Conflicting reuse or a stale version returns 409.

The optional arrival estimate comes from the driver. `SHARE` opens a new window (30 minutes by default). `HIDE` ends customer access and `STOP` closes the session. Omit the stop and estimate for both actions. After `REPORT`, share the next stop separately.

### Upload GPS readings

Send `POST /trips/{tripId}/positions` with up to 50 readings. Increment the sequence within the session and preserve it through offline retries.

```json
{
  "deviceId": "ca2fac42-ef6e-4b14-b18f-ba49b43d3bf9",
  "sessionId": "be1216d5-1edf-4297-93c2-4189e715c14e",
  "points": [
    {
      "sequence": 1,
      "latitude": 43.238949,
      "longitude": 76.889709,
      "accuracyMeters": 8,
      "observedAt": "2026-12-29T10:01:12+05:00"
    }
  ]
}
```

Use timestamps with a time zone between session start and server receipt. Space new batches at least two seconds apart (429). A repeated reading returns `replay: true`. Reusing a sequence with changed data rejects the batch (409). Only `VALID` readings advance the marker. History retains `LATE`, `INACCURATE` (over 100 m) and `JUMP` (over 180 km/h after allowing for GPS error) readings.

### Read a position

| Caller   | GET path                                    | Result                                                                                                                                     |
| -------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Supplier | `/trips/{tripId}/positions?page=1&limit=50` | History, newest first, up to 100 readings per page                                                                                         |
| Supplier | `/trips/{tripId}/latest`                    | Last valid position in the active session                                                                                                  |
| Seller   | `/links/{linkId}/orders/{orderId}/latest`   | Position rounded to three decimal places, vehicle plate and timing for this visit. Add `?lineId={lineId}` to distinguish split deliveries. |

A seller sees only readings taken after sharing began. `WAITING` means there is no eligible position yet. `LIVE` can include an arrival estimate. `STALE` marks readings at least 60 seconds old by default. `ARRIVED` requires the driver's arrival action and a fresh reading. Clear the marker on 404, including after a revoked link, expired window, stop report, cancellation or trip completion.

Replace `/latest` with `/stream` for server-sent events. The BFF sends a `position` event immediately and rechecks identity and access every ten seconds. On a `closed` event, close the event source and clear the marker. Treat a disconnected stream as unavailable until reauthorized.

## Documents

Use `/api/v1/documents/links/{linkId}/orders/{orderId}` as the base path. Find the relevant `FULFILL` event in the [order history](#commerce). Its Commerce version identifies the accepted line, including a partial delivery or pickup. The document has its own version starting at zero.

Either partner's ADMIN or OPERATOR can issue the first record with `POST /{fulfillmentVersion}`. AUDITOR has read access. Every request requires an active link and access to the order site.

```json
{
  "operationId": "e01e6bb4-cc67-4f96-94d8-4bbd4b906d63",
  "version": 0,
  "action": "ISSUE"
}
```

The response includes the immutable Commerce basis, current state, version and revision history. Employee IDs are visible within the employee's organization. Both parties can read shared notes and download evidence.

Send further actions to the same URL. Use a new operation UUID and the last document version. A retry with the original payload returns the original revision history. Conflicting reuse or a stale version returns 409.

| Action    | Caller               | Effect                                                                                                       |
| --------- | -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `ISSUE`   | Either party         | Creates one pending record for the fulfillment                                                               |
| `ACCEPT`  | Other party          | Accepts a pending version                                                                                    |
| `DISPUTE` | Other party          | Records a disagreement on a pending version. Include a reason in `note`                                      |
| `CORRECT` | Issuing organization | Adds a revision and returns the document to pending review. Include `note` and optionally `declaredQuantity` |

For example, after the recipient disputes version 1, the issuer can submit a recount for approval.

```json
{
  "operationId": "b071ff4f-383d-4182-93de-f8ec0923bc2b",
  "version": 2,
  "action": "CORRECT",
  "note": "The recount excludes three damaged crates.",
  "declaredQuantity": 37
}
```

The original quantity and prior decisions remain visible. A document decision has no effect on the warehouse balance or charges. Each document supports up to 250 revisions. These approvals record an internal decision without an external electronic signature.

Each action accepts one optional `evidenceBase64` field. Use standard Base64 without a data URL prefix. The server checks size (180 KiB decoded), JPEG or PNG file signatures and the SHA-256 digest on retrieval. Treat downloads as untrusted files. Malware scanning is outside this prototype.

| GET path relative to the order                       | Result                                                            |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| `?page=1&limit=20`                                   | Summaries by descending fulfillment version, maximum 100 per page |
| `/{fulfillmentVersion}`                              | Full record and revision history                                  |
| `/{fulfillmentVersion}/print`                        | Downloadable Russian HTML copy for printing                       |
| `/{fulfillmentVersion}/revisions/{version}/evidence` | Original attachment for that revision                             |

## Notifications

Use `GET /api/v1/notifications/links/{linkId}?unread=true&limit=20` for the signed-in employee's unread inbox. Omit `unread` to include previously read notices. Follow `next` as `before` until absent. Each request examines up to 50 candidates. A page can be empty and still have a cursor when reminders have become obsolete.

| Kind                  | Recipient and timing                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `APPROACH`            | Seller during the specific live window for the order. Open [Tracking](#tracking) for coordinates |
| `OVERDUE`             | Both parties after the due date while Inventory reports an outstanding returnable receipt        |
| `APPROVAL`            | Counterparty after issue or correction                                                           |
| `DISPUTE`, `ACCEPTED` | Issuer after the counterparty records its decision                                               |

Document notices identify the historical decision by `orderId`, `fulfillmentVersion` and `revision`. Read the document for its current state. Delivery is asynchronous. Notices start with new events after deployment. Earlier fulfillments can still serve as document bases.

- `PUT /api/v1/notifications/links/{linkId}/{id}/read` marks one visible notice read for the current user. Repeating the request preserves its first read time.
- `GET /api/v1/notifications/settings` returns the current user's muted categories.
- `PUT /api/v1/notifications/settings` with `{"muted":["ACCEPTED"]}` replaces the list. Use `{"muted":[]}` to restore all categories.

The inbox is the only delivery channel. If a dependency is unavailable, retry the request before treating the inbox as empty.

## Reporting

Use an ADMIN or AUDITOR session under `/api/v1/reports`. Container and handover reports require an active link and a permitted site. Period statements also support [settlement after revocation](#settlement-after-revocation). Times must include a time zone. The interval includes `from` and excludes `to`. Its end cannot be in the future. Use UTC or encode a positive offset with `%2B`.

### Period reports

For a site, append one of these paths to `/api/v1/reports/links/{linkId}/sites/{siteId}`.

```http
GET /containers?from=2026-11-30T19:00:00Z&to=2026-12-29T19:00:00Z
GET /statement?contractVersion=1&from=2026-11-30T19:00:00Z&to=2026-12-29T19:00:00Z
```

Use `/containers.csv` or `/statement.csv` with the same parameters to download UTF-8 CSV. JSON responses include the normalized period, scope and source update time.

The container report groups all contracts at the site by packaging type and return policy. A returnable receipt adds one outstanding unit. Handing it to the driver keeps the obligation open until the supplier accepts the return. Non-returnable receipts count only toward received quantities. The closing balance includes disputed, returning and lost units. These categories can overlap. `over30Days` measures time since receipt independently of the contractual due date. Mean cycle hours cover returns accepted in the period, including units received earlier.

The statement covers one contract version. It shows opening and closing debt, advances, allocated deposit balances, signed changes, activity by posting type and the age of unpaid charges at period end. Amounts are decimal strings in minor KZT units. Age bands start at 0, 30, 60 and 90 days after posting. `latePostings` counts deliveries accepted during the period but posted after its cutoff. A first read can synchronize older deliveries into the current journal. The posting date determines the accounting period.

### Handover audit

`GET /api/v1/reports/links/{linkId}/orders/{orderId}/{fulfillmentVersion}/audit` requires an issued [handover document](#documents). The timeline combines Commerce acceptance, linked stock movements, document decisions and relevant financial entries. It shows the original quantity beside the latest declared quantity. A split payment contributes only the allocation linked to this handover. Evidence checksums identify attachments retrieved through Documents.

### Synchronization comparison

Send `POST /api/v1/reports/sync/comparison` with the original list of warehouse `TRANSFER` intentions in submission order. Each item starts at one common version within the sample. Supply one row per distinct operation and count retries in `attempts`. Keep the request within 1,000 rows and the gateway body limit. The endpoint reads existing Inventory records without submitting movements.

```json
{
  "samples": [
    {
      "operationId": "9206edd8-0f73-4c52-8eb6-9de9d1ea68fa",
      "itemId": "11ca14ca-827c-4bf2-b410-dd5cbb1e89bd",
      "siteId": "e6226aa2-3185-4eab-a1f8-9f417c55e89c",
      "version": 3,
      "observedAt": "2026-12-29T09:10:00+05:00",
      "connected": false,
      "attempts": 10
    }
  ]
}
```

| Field                            | Interpretation                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `online`                         | B0 drops offline intentions and accepts the first connected transfer per item. Later competing requests are rejected.                      |
| `lastWrite`                      | B1 keeps the latest observed timestamp per item. The lexicographically greatest operation UUID breaks ties. Earlier intentions are hidden. |
| `actual`                         | Inventory's stored outcome for the current organization. `UNRECORDED` means no matching original transfer was found.                       |
| `effects`                        | Count of actual movements for the operation and any reviewed reapplication.                                                                |
| `captureToReceiptMs`, `reviewMs` | Differences between recorded timestamps when available. Device clock skew can affect the first value.                                      |

The two controls assume valid transfers from the same initial state. A mismatch with a saved transfer's item, destination, version or stored observation time returns 409. A resolved conflict retains its original outcome and exposes its decision separately. Save the input and output with the [experiment record](../verification.md#target-project-evaluation).

## Email verification, recovery and 2FA

With `AUTH_REQUIRE_EMAIL_VERIFICATION=true`, registration returns `verificationRequired: true` until the email is confirmed. The frontend reads the token from its email link fragment and sends `{ token }` to `POST /auth/email-confirmation`. The user can sign in once a moderator approves the company. To request a new link, send `{ email }` to `POST /auth/email-confirmation/request`.

To change your email, send `{ email, currentPassword }` to `POST /auth/email-confirmation/change`. The password is required for password accounts. The link goes to the new address. Send its `{ token }` to `POST /auth/email-confirmation/change/confirm`, then sign in again.

Password recovery uses `POST /auth/password-recovery/reset` with `{ email }` and `POST /auth/password-recovery/new` with `{ token, password }`. The token comes from the frontend link fragment. Reset invalidates existing sessions.

A user with a verified email enables or disables 2FA with `POST /auth/two-factor` and `{ enabled }`. Send the same request with the emailed six-digit `code` to confirm. If login returns `twoFactorRequired: true`, resubmit the email, password and a fresh code. Codes expire in ten minutes and allow five incorrect attempts.

With reCAPTCHA configured, send the v3 response in the `recaptcha` header. Use action names `register`, `login`, `email_confirmation`, `password_reset` and `new_password` for their corresponding requests.

## Google OAuth

Request `GET /auth/oauth/connect/google` with cookies enabled and navigate to the returned URL. The provider redirects to the backend callback and the backend redirects to `AUTH_FRONTEND_URL/auth/oauth?status=…`. For `signedIn`, read `GET /auth/me` with the cookie. For `twoFactorRequired`, send the email code to `POST /auth/oauth/complete/google` from the same browser. For `verificationRequired`, confirm the email and repeat Google sign-in.

An unknown Google identity returns `registrationRequired` when registration is open. Send `{ organizationName, legalForm, name, phone }` to `POST /auth/oauth/register/google` (reCAPTCHA action `register` if configured). Open the returned URL in the same browser within ten minutes. The callback creates a pending application using the Google email. Handle `pendingReview`, `verificationRequired` and `organizationInactive` without opening a workspace.

To connect Google to an existing account, sign in first and use `POST /auth/oauth/link/google`. Follow the returned URL in the same browser.
