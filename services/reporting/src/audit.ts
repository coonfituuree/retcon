import type {
  AuditReport,
  AuditStep,
  HandoverDocument,
  ReportJournal,
  StockFacts,
} from '@retcon/contracts';
import { consistent } from './rules';

export function audit(
  doc: HandoverDocument,
  stock: StockFacts,
  journal: ReportJournal,
): AuditReport {
  const b = doc.basis;
  const steps: AuditStep[] = [
    {
      source: 'COMMERCE',
      action: 'FULFILL',
      at: b.acceptedAt,
      id: b.operationId,
      version: b.fulfillmentVersion,
      quantity: b.quantity,
      organizationId: b.acceptedBy,
    },
  ];
  const receiptIds = new Map(b.receipts.map((r) => [r.operationId, r.itemId]));
  const active = new Set<string>();
  const charges = new Set<string>();
  const deposits = new Set<string>();
  const purposes = new Map<string, string>();
  const matched = new Set<string>();
  // Match a single circulation cycle. A later dispatch of the same crate belongs to another order.
  for (const m of stock.items) {
    const receipt = m.operationId;
    if (
      receiptIds.get(receipt) === m.itemId &&
      m.action === (b.direction === 'DELIVERY' ? 'RECEIVE' : 'ACCEPT_RETURN')
    ) {
      active.add(m.itemId);
      matched.add(receipt);
      if (b.direction === 'DELIVERY' && m.returnPolicy === 'RETURNABLE') deposits.add(receipt);
    }
    if (!active.has(m.itemId)) continue;
    steps.push({
      source: 'INVENTORY',
      id: m.operationId,
      at: m.at,
      itemId: m.itemId,
      action: m.action,
      quantity: m.quantity,
      version: m.version,
    });
    if (m.action === 'ACCEPT_RETURN' || m.returnPolicy === 'NON_RETURNABLE')
      active.delete(m.itemId);
  }
  consistent(matched.size === b.receipts.length);
  for (const r of doc.revisions) {
    steps.push({
      source: 'DOCUMENTS',
      action: r.action,
      id: doc.documentId,
      at: r.at,
      version: r.version,
      quantity: r.declaredQuantity,
      note: r.note,
      evidenceSha256: r.evidence?.sha256,
      organizationId: r.organizationId,
      actorId: r.authorId,
    });
  }
  let posted = false;
  for (const e of journal.entries) {
    const delivery =
      e.action === 'DELIVERY' &&
      e.operationId === b.operationId &&
      e.orderId === b.orderId &&
      e.lineId === b.lineId;
    if (e.action === 'PAYMENT' && e.purpose) purposes.set(e.id, e.purpose);
    const purpose = e.purpose ?? (e.paymentId ? purposes.get(e.paymentId) : undefined);
    const direct = e.targetId && (e.action === 'ADJUST' ? charges : deposits).has(e.targetId);
    const targets = purpose === 'CHARGE' ? charges : deposits;
    const allocations = e.allocations.filter((a) => targets.has(a.targetId));
    if (!delivery && !direct && !allocations.length) continue;
    if (delivery) {
      posted = true;
      charges.add(e.id);
    }
    if (e.action === 'COMPENSATION') charges.add(e.id);
    // Split payments can cover unrelated orders. Only the linked portion belongs here.
    const amountMinor = allocations.length
      ? String(allocations.reduce((total, a) => total + BigInt(a.amountMinor), 0n))
      : e.amountMinor;
    steps.push({ source: 'SETTLEMENTS', id: e.id, at: e.postedAt, action: e.action, amountMinor });
  }
  consistent(b.direction !== 'DELIVERY' || posted);
  steps.sort((a, b) => a.at.localeCompare(b.at));
  return {
    linkId: b.linkId,
    siteId: b.siteId,
    orderId: b.orderId,
    fulfillmentVersion: b.fulfillmentVersion,
    contractVersion: b.contractVersion,
    documentId: doc.documentId,
    state: doc.state,
    asOf: new Date().toISOString(),
    acceptedQuantity: b.quantity,
    declaredQuantity: doc.revisions.at(-1)!.declaredQuantity,
    steps,
  };
}
