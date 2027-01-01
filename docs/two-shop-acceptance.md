# Two-shop acceptance run

This is the procedure for the [two-shop case](future/11-seller-supplier-plan.md#worked-acceptance-scenario). All figures below are expected values. Record observations separately when the local stack is available. Use synthetic accounts and locations.

## Setup

Follow the [runbook](architecture/backend.md) and check gateway readiness. Use the [API examples](prototype/api.md) with the prefix `/api/v1`. Keep separate sessions for the platform moderator, supplier S and shops A and B. Use a fresh UUID for each write that accepts `operationId`. Save the original body and current version after each step.

1. Register S, A and B. Expect 202 and no workspace session. Confirm email where required. Attempt approval before contact (409), then record `CONTACT` and `APPROVE` and sign in. Confirm an ordinary company ADMIN cannot review applications.
2. As S, add a driver and two operators. Add an auditor and an operator to A. Create three internal warehouses W1–W3, two seller counterparties and one delivery site per seller. Invite A and B separately. Each shop accepts its own link.
3. Save the two link IDs and site IDs. Publish contract version 1 on each link. Set the bottle price to 1,000 tiyn, carton price to 500 and crate price to zero. Set a 10,000 tiyn deposit and 14-day return term per crate. Use the following orders and confirm both as S.

| Shop | Bottles | Returnable crates | Non-returnable cartons | Goods and packaging charges, tiyn |
| ---- | ------: | ----------------: | ---------------------: | --------------------------------: |
| A    |      60 |                10 |                      2 |                            61,000 |
| B    |      30 |                 5 |                      3 |                            31,500 |

## Delivery and visibility

1. Register 15 individual crates at W1 and two carton lots of quantities 2 and 3. Label the crates A1–A10 and B1–B5 in the run record. Dispatch each item to its designated link and site. Record item IDs and versions.
2. Plan one [trip](prototype/api.md#logistics) with stops A then B inside both order windows. Assign the driver, load the full quantities and depart. S sees both allocations. Each seller sees only its order in `GET /logistics/links/{linkId}/orders/{orderId}/visits`. A request by A using B's IDs must fail.
3. Start [tracking](prototype/api.md#tracking) on the driver's device, share A and upload a valid reading observed after sharing. Check A's rounded position and approach notice. B must have no position. After arrival and reporting at A, A's stream must close on revalidation. Share B and verify that A's last point is never shown to B. Upload a fresh reading for B.
4. At each stop, have the shop `RECEIVE` its packaging and `FULFILL` each confirmed order line. Specify the quantity for bottles and receipt operation IDs for packaging. Record the driver's actual quantities separately. S reconciles each stop against the fulfillment versions and the driver finishes the trip. The map must close.
5. Issue a document for A's crate line. Dispute it as A, correct it as S and accept the revision as A. Check the inbox and [audit](prototype/api.md#handover-audit) for all decisions. Inventory and charges must remain unchanged.

## Offline capture and returns

On a separate crate in W1, use [two offline transfers](prototype/api.md#reviewing-two-offline-transfers) from the same version to W2 and W3. Send W2 first and repeat the original batch ten times. Expect one movement. Changing only the device or observation instant must yield `ID_REUSED`. The same instant expressed with a different UTC offset must replay. The W3 transfer must conflict. Reapply it as ADMIN at the current version. Save the [comparison](prototype/api.md#synchronization-comparison) before and after review. The original conflict must retain its ID and the reapplication must have its own ID.

Use the [settlement statement](prototype/api.md#settlements) to allocate 100,000 tiyn to A's ten crate receipts, 10,000 each. Record a separate CHARGE payment of 61,000 with only 60,000 allocated to bottles. Save the payment ID. A has a 1,000 advance and a separate 1,000 carton debt.

| Checkpoint                                   | A outstanding | A disputed | B outstanding |
| -------------------------------------------- | ------------: | ---------: | ------------: |
| After both deliveries                        |            10 |          0 |             5 |
| A hands over A1–A8 and retries the batch     |            10 |          0 |             5 |
| S accepts A1–A7 at W1 and disputes A8        |             3 |          1 |             5 |
| S accepts A8 and inspects all eight as READY |             2 |          0 |             5 |

Compare Inventory balances, container reports and deposit rows after each checkpoint. Use a period starting before dispatch and ending after the checkpoint. The five cartons create zero return obligations. Refund 80,000 against the eight released receipts. Repeating that refund must leave 20,000 allocated to A9 and A10.

## Termination

1. Create a stale `HAND_OVER` on A9 as A. Record the conflict ID, operation ID and queue total. Revoke A's link. Reuse A's session. The partner details, orders, map, documents, inbox and shared stock must be unavailable. The stale conflict must disappear from the total and page. Its detail, receipt, dismissal and reapplication must fail. B keeps access.
2. Using the saved IDs, read A's statement as ADMIN and AUDITOR. Expect `linkState=REVOKED`. A's operator, B and a request mixing A's link with B's site must fail. A cancelled invitation must give no settlement access.
3. As S, try an unallocated payment and a positive adjustment. Both must fail. Pay the remaining 1,000 against the carton charge and record a 1,000 [advance refund](prototype/api.md#settlement-after-revocation). A repeat must have one effect. A further refund with a different ID and reference must fail.
4. S records physical pickup of A9 and A10 with reasons, accepts both into W1, inspects them as READY and records the remaining 20,000 refund. Expect zero outstanding, advances, deposit balance and debt for A. Reconcile the period statement with the ledger. B still owes five crates and 31,500 tiyn. A new invitation must not inherit the old account.

## Run record

| Commit and time | Step and actor | Operation or request ID | Expected | Observed | Evidence or issue |
| --------------- | -------------- | ----------------------- | -------- | -------- | ----------------- |
|                 |                |                         |          |          |                   |

Record the environment and service versions. Keep tokens, cookies, credentials and personal details out of saved responses. Mark skipped steps explicitly.
