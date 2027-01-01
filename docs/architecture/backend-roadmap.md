# Backend delivery plan

The supplier sends goods to several shops on one trip. Each shop sees its own deliveries and hands empty containers back. Both parties need to explain the balance from confirmed operations. The [two-shop example](../future/11-seller-supplier-plan.md#worked-acceptance-scenario) is the reference scenario.

Auth owns identity and sessions. The BFF authenticates each request and passes signed context to the service that owns the data. Web and mobile clients share the HTTP API. Each stage adds the necessary internal gRPC contracts, migrations, configuration and public endpoints.

The HTTP API covers [directories](../prototype/api.md#registry), [partner invitations](../prototype/api.md#partner-links) and [inventory](../prototype/api.md#inventory). [Stage 4](../prototype/api.md#offline-sync-and-conflict-review) adds the server side of batch synchronization and conflict review. [Stage 5](../prototype/api.md#commerce) adds contract versions, orders, partial handovers and pickup requests. [Stage 6](../prototype/api.md#settlements) adds payments, deposits and statements. [Stage 7](../prototype/api.md#logistics) adds fleet management, ordered stops and cargo reconciliation. [Stage 8](../prototype/api.md#tracking) adds driver GPS sessions, position history and live updates for the next recipient. [Stage 9](../prototype/api.md#documents) adds handover documents and [in-app notices](../prototype/api.md#notifications). [Stage 10](../prototype/api.md#reporting) adds period reports, audit history and a comparison of recorded transfers with two control models. The [evaluation](../verification.md#target-project-evaluation) still requires measured runs. Auth handles [company activation](#company-registration-and-activation).

## Delivery order

| Stage | Service and scope                                 | Observable outcome                                                                                                                                                                                                                                       |
| ----- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Registry and BFF                                  | An administrator registers shops, sites, products and both kinds of packaging. Staff can find them by code or name within their organization.                                                                                                            |
| 2     | Partner links in Registry and permissions in Auth | A supplier invites a shop to specific sites. The seller accepts, switches between linked suppliers and loses access when a link is revoked.                                                                                                              |
| 3     | Inventory                                         | Issue, reserve, transfer, inspect and return serialized items. Record non-returnable quantities separately. Each item has a holder, version and movement history.                                                                                        |
| 4     | Offline synchronization and conflict review       | The BFF accepts operation batches. Inventory records each result with its operation ID in the same transaction as the movement. Replays return the saved result. A conflicting transfer remains available for an administrator to resolve with a reason. |
| 5     | Commerce                                          | Orders keep the agreed contract version for one destination. Inventory receipts confirm packaging quantities. Partial handovers leave an open quantity. A shop can request a separate pickup.                                                            |
| 6     | Settlements                                       | Track deposits, charges, payments and adjustments by contract. Reconcile money and return obligations separately. Replayed events have one financial effect.                                                                                             |
| 7     | Logistics                                         | Assign drivers and vehicles, order stops and reconcile the planned load with each recipient's allocation. Record actual delivery and pickup separately.                                                                                                  |
| 8     | Tracking                                          | Accept timestamped locations from the assigned device. Publish permitted updates through the BFF. Mark stale positions and end access on completion, cancellation or revocation.                                                                         |
| 9     | Documents and Notifications                       | Preserve handover documents, evidence and corrections. Deliver deduplicated notices for approaching deliveries, overdue returns and disputes.                                                                                                            |
| 10    | Reporting and evaluation                          | Rebuild statements from confirmed facts, follow a discrepancy through the audit history and compare synchronization outcomes under the same workload.                                                                                                    |

## Company registration and activation

Password and Google registration both require the applicant's name, phone, business name and legal form (ИП, ТОО or АО). Auth stores the application with the first administrator. A platform moderator records contact before approval. Applicants can verify email while waiting.

The [moderation API](../prototype/api.md#company-moderation) records the reviewer, time and reason for each decision. Suspension revokes employee access. Existing companies retain their previous access state during migration. The client still needs the new form, pending state and moderator screens.

## Decisions for the first scenario

Use the [two-shop acceptance run](../two-shop-acceptance.md) to record the observed results.

- A counterparty is a local record. Only an accepted link grants access to specific shared data. Employee roles and business relationships have separate scopes.
- Supplier acceptance closes the physical obligation. The first inspection releases serviceable deposits. Confirm these rules with the pilot company before operational use.
- Commerce records deliveries transactionally. Settlements pulls them on demand and deduplicates by outbox position.
- For the [diploma evaluation](../verification.md), compare online-only capture, last-write-wins and explicit conflict review. Record duplicate effects, unresolved conflicts and lost operations. Keep the original observations available for review.
