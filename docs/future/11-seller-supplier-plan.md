# Seller and supplier deliveries

This plan extends Retcon's [delivery roadmap](09-delivery-roadmap.md). The features below are planned. The existing diploma work on individual container history, offline operations and conflict review remains part of the delivery cycle.

## Product decisions

The **seller** is the shop receiving goods from a **supplier**. The supplier ships goods in packaging. The seller hands used returnable containers back to the supplier, who receives and records them. A shop can work with several suppliers. A supplier can deliver different goods to several shops on one trip.

| Participant | What they need to see and do                                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seller      | Open a supplier tab, select a delivery and see the approaching vehicle on a map, the goods and quantities coming to this shop, the packaging and the empties to hand back. |
| Supplier    | Open a trip, see the total load and expand each recipient and stop to see exactly which products, quantities and packaging to deliver and what to collect.                 |
| Both        | Review what was handed over in each direction and the outstanding returnable balance for this relationship. Track non-returnable packaging too.                            |

Provide a website and a companion application for phones and tablets. Keep delivery identifiers, accepted quantities and balances consistent across clients.

## Proposed workflow

1. **Connect partners.** The supplier invites a seller to a specific partner record. The seller accepts. Scope access to the confirmed relationship and allowed sites. A seller with two suppliers can switch between them under one sign-in. These business relationships are distinct from employee permissions such as administrator or operator.
2. **Prepare the load.** Allocate product lines and packaging to each delivery and stop. Group by shop and address. Show planned, loaded, accepted and missing quantities. A split delivery keeps its unfulfilled lines open. Check the trip totals against the sum of its allocations.
3. **Share the approach.** Show the assigned vehicle only during the agreed approach to that seller's stop. Show the last update time and estimated arrival when available. Hide other customers, route history and cargo. End live access at completion, cancellation or revocation. Keep the delivery list usable during a map outage.
4. **Exchange containers.** Record deliveries and collections separately, even during one visit. Allow a later pickup without a new sale. Record what the seller handed over, what is in transit and what the supplier accepted. Preserve discrepancies, damage evidence and the final decision.
5. **Reconcile.** Group balances by supplier, seller, contract, owner and container type. Show site details and link every change to its document. Apply the [accounting rules](03-accounting-and-settlements.md) once per confirmed operation, including retries from a phone.

## Worked acceptance scenario

Start with zero balances. A supplier loads 90 bottles, 15 returnable crates and 5 non-returnable cartons for two shops.

| Stop   |      Goods | Returnable crates | Non-returnable cartons |
| ------ | ---------: | ----------------: | ---------------------: |
| Shop A | 60 bottles |                10 |                      2 |
| Shop B | 30 bottles |                 5 |                      3 |

The supplier sees both allocations. Shop A sees only its own delivery, even when requesting B's identifier directly or subscribing to tracking updates. After both shops accept their deliveries, A owes 10 crates and B owes 5. The five cartons appear in delivery history and create zero return obligations.

On a later pickup A hands over eight crates. The supplier accepts seven and flags one for review. Under the proposed acceptance rule, A has three outstanding, including one disputed. B still has five. Replaying the pickup after a lost response leaves both balances intact. Accepting the disputed crate later brings A to two. The original documents remain visible.

## Implementation order

These steps refine the existing phases. The sequencing and scope of each release are proposals.

| Step                         | Deliverable                                                                                                          | Check before moving on                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. Access and Registry       | Reuse Auth and BFF. Build the signed-in web workspace, partner links, sites, products and packaging types.           | One seller can switch suppliers. Revoked access fails through HTTP and internal gRPC.                            |
| 2. Inventory                 | Record individual returnable items, non-returnable delivery quantities and separate movements in each direction.     | Repeat a partial return and verify the history and balance.                                                      |
| 3. Offline diploma scenario  | Persist pending operations across restarts, retry with stable IDs and review conflicting transfers.                  | Two users move the same crate offline. One confirmed movement and a reviewable conflict survive synchronization. |
| 4. Orders and reconciliation | Add contract snapshots, supplier tabs, per-stop allocations, pickup requests and shared statements.                  | Reproduce the two-shop example and reconcile any agreed deposits separately.                                     |
| 5. Trips and tracking        | Assign a driver and vehicle, publish scoped updates and handle stale GPS.                                            | Switch stops, lose connectivity and cancel a visit. Verify who can see the vehicle at each step.                 |
| 6. Companion app             | Reuse the web API. Prioritize phone scanning and handover, tablet load checks and a map alongside the delivery list. | Test on a phone and tablet, including restart offline, recovery and agreement with the website.                  |
| 7. End-to-end review         | Run the complete trip, return, dispute and correction across clients.                                                | Verify access boundaries, totals, documents and replay behavior against the worked example.                      |

## Decisions still open

- Which handover closes a return obligation under each contract, driver pickup or warehouse acceptance? The example uses warehouse acceptance.
- Is non-returnable packaging included in the goods price or billed separately? Does a returnable type require a deposit?
- Which phone and tablet platforms are required? Choose the app framework and GPS source after testing scanning, offline storage and locked-screen behavior on target devices.
- How long may a seller see an approaching vehicle, and what records remain available after a partnership ends?
