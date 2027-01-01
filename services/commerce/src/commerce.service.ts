import type { NoticeEvent } from '@retcon/contracts';
import { queueNotices } from '@retcon/platform';
import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import { orderStates } from '@retcon/contracts';
import type {
  AppliedReceipt,
  BillingBatch,
  HandoverKey,
  Handover,
  BillingRequest,
  BillingDelivery,
  CommerceOrder,
  CommercePage,
  ContractKey,
  ContractSnapshot,
  CreateOrder,
  EventQuery,
  OrderChange,
  OrderEvent,
  OrderKey,
  OrderQuery,
  PartnerLinkDetails,
  PublishContract,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource, QueryFailedError } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { CommerceSources } from './commerce-sources';
import {
  changeInput,
  check,
  conflict,
  contractInput,
  denied,
  fail,
  id,
  missing,
  numberIn,
  orderInput,
  page,
  site,
} from './rules';

type Document = ContractSnapshot | CommerceOrder;
type Command = PublishContract | CreateOrder | OrderChange;
type Result<T> = { value: T; event?: OrderEvent };
function now() {
  return new Date().toISOString();
}

@Injectable()
export class CommerceService {
  public constructor(
    private readonly db: DataSource,
    private readonly sources: CommerceSources,
  ) {}

  public async check() {
    await this.db.query(
      'SELECT 1 FROM commerce_orders, commerce_contracts, commerce_commands, commerce_receipts, commerce_billing_outbox LIMIT 0',
    );
    return { ready: true };
  }

  private async write<T extends Document>(
    actor: WorkspacePrincipal,
    command: Command,
    apply: (tx: EntityManager, scope: PartnerLinkDetails) => Promise<Result<T>>,
  ): Promise<T> {
    if (actor.role === 'AUDITOR') denied();
    const { linkId, operationId } = command;
    try {
      return await this.db.transaction(async (tx) => {
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
          actor.tenantId + ':' + operationId,
        ]);
        // A retry may have waited for another writer while the partner link was revoked.
        const scope = await this.sources.scope(actor, linkId);
        const [prior] = await tx.query<{ matches: boolean; result: T }[]>(
          'SELECT request=$3::jsonb AND actor_id=$4 AS matches,result FROM commerce_commands WHERE tenant_id=$1 AND operation_id=$2',
          [actor.tenantId, operationId, command, actor.sub],
        );
        if (prior) {
          if (!prior.matches) fail(status.ALREADY_EXISTS, 'Operation ID already used');
          if ('siteId' in prior.result) site(scope, prior.result.siteId);
          return prior.result;
        }
        const { value, event } = await apply(tx, scope);
        const orderId = 'orderId' in value ? value.orderId : null;
        await tx.query(
          `INSERT INTO commerce_commands
      (tenant_id,operation_id,actor_id,link_id,order_id,version,request,result,event)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            actor.tenantId,
            operationId,
            actor.sub,
            linkId,
            orderId,
            value.version,
            command,
            value,
            event ?? null,
          ],
        );
        if (
          event?.action === 'FULFILL' &&
          'lines' in value &&
          value.lines.some((line) => line.lineId === event.lineId && line.direction === 'DELIVERY')
        ) {
          // Allocate positions in commit order for each link, even across concurrent orders.
          await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [linkId]);
          await tx.query(
            `INSERT INTO commerce_billing_outbox
           (link_id,site_id,contract_version,tenant_id,operation_id) VALUES($1,$2,$3,$4,$5)`,
            [linkId, value.siteId, value.contractVersion, actor.tenantId, operationId],
          );
        }
        if (event?.receipts.length && 'lines' in value) {
          const notices: NoticeEvent[] = [];
          for (const receipt of event.receipts) {
            if (!receipt.dueAt || receipt.returnPolicy !== 'RETURNABLE') continue;
            for (const recipientId of [value.sellerId, value.supplierId]) {
              notices.push({
                kind: 'OVERDUE',
                linkId,
                siteId: value.siteId,
                orderId: value.orderId,
                recipientId,
                sourceId: receipt.operationId,
                at: receipt.dueAt,
                lineId: event.lineId,
                fulfillmentVersion: event.version,
              });
            }
          }
          await queueNotices(tx, actor, ...notices);
          await tx.query(
            `INSERT INTO commerce_receipts(tenant_id,receipt_id,link_id,order_id,line_id,version)
       SELECT $1::uuid,receipt_id,$2::uuid,$3::uuid,$4::uuid,$5::int FROM unnest($6::uuid[]) AS ids(receipt_id)`,
            [
              actor.tenantId,
              linkId,
              orderId,
              event.lineId,
              value.version,
              event.receipts.map((r) => r.operationId),
            ],
          );
        }
        return value;
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        'code' in error.driverError &&
        error.driverError.code === '23505'
      ) {
        fail(status.ALREADY_EXISTS, 'Receipt or operation already recorded');
      }
      throw error;
    }
  }

  private async latest(tx: EntityManager, linkId: string) {
    // Serialize publication and request creation, including the first version.
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [linkId]);
    const [row] = await tx.query<{ snapshot: ContractSnapshot }[]>(
      'SELECT snapshot FROM commerce_contracts WHERE link_id=$1 ORDER BY version DESC LIMIT 1',
      [linkId],
    );
    return row?.snapshot;
  }

  public async publish(actor: WorkspacePrincipal, raw: PublishContract): Promise<ContractSnapshot> {
    if (actor.role !== 'ADMIN') denied();
    const c = contractInput(raw);
    return this.write<ContractSnapshot>(actor, c, async (tx, { link }) => {
      if (actor.tenantId !== link.supplierId) denied();
      const current = await this.latest(tx, link.id);
      if ((current?.version ?? 0) !== c.expectedVersion)
        fail(status.ABORTED, 'Contract has changed');
      const catalog = await this.sources.catalog(actor, c.catalog);
      const value: ContractSnapshot = {
        linkId: link.id,
        supplierId: link.supplierId,
        sellerId: link.sellerId,
        version: c.expectedVersion + 1,
        effectiveAt: now(),
        currency: 'KZT',
        terms: c.terms,
        catalog,
      };
      await tx.query('INSERT INTO commerce_contracts(link_id,version,snapshot) VALUES($1,$2,$3)', [
        link.id,
        value.version,
        value,
      ]);
      return { value };
    });
  }

  public async contract(actor: WorkspacePrincipal, key: ContractKey) {
    const linkId = id(key.linkId);
    if (key.version !== undefined) numberIn(key.version, 1, 2147483647);
    await this.sources.scope(actor, linkId);
    const [row] = await this.db.query<{ snapshot: ContractSnapshot }[]>(
      'SELECT snapshot FROM commerce_contracts WHERE link_id=$1 AND ($2::int IS NULL OR version=$2) ORDER BY version DESC LIMIT 1',
      [linkId, key.version ?? null],
    );
    if (!row) missing();
    return row.snapshot;
  }

  public async create(actor: WorkspacePrincipal, raw: CreateOrder): Promise<CommerceOrder> {
    const c = orderInput(raw);
    return this.write<CommerceOrder>(actor, c, async (tx, scope) => {
      const destination = site(scope, c.siteId);
      const contract = await this.latest(tx, c.linkId);
      if (!contract) missing();
      if (contract.version !== c.contractVersion) fail(status.ABORTED, 'Contract has changed');
      const lines = c.lines.map((line) => {
        const entry = contract.catalog.find((e) => e.entryId === line.entryId);
        if (!entry) missing();
        if (line.direction === 'PICKUP' && entry.returnPolicy !== 'RETURNABLE')
          conflict('Pickup requires returnable packaging');
        return { ...line, entry, lineId: randomUUID(), fulfilled: 0, remaining: line.quantity };
      });
      const value: CommerceOrder = {
        ...destination,
        orderId: randomUUID(),
        linkId: c.linkId,
        supplierId: contract.supplierId,
        sellerId: contract.sellerId,
        requestedBy: actor.tenantId,
        contractVersion: contract.version,
        windowStart: c.windowStart,
        windowEnd: c.windowEnd,
        version: 1,
        state: 'REQUESTED',
        createdAt: now(),
        lines,
      };
      await tx.query(
        `INSERT INTO commerce_orders(link_id,order_id,site_id,contract_version,created_at,document)
    VALUES($1,$2,$3,$4,$5,$6)`,
        [c.linkId, value.orderId, c.siteId, contract.version, value.createdAt, value],
      );
      return {
        value,
        event: {
          operationId: c.operationId,
          organizationId: actor.tenantId,
          at: value.createdAt,
          version: 1,
          action: 'CREATE',
          receipts: [],
        },
      };
    });
  }

  private async load(tx: EntityManager, scope: PartnerLinkDetails, orderId: string, lock = false) {
    const [row] = await tx.query<{ document: CommerceOrder }[]>(
      'SELECT document FROM commerce_orders WHERE link_id=$1 AND order_id=$2' +
        (lock ? ' FOR UPDATE' : ''),
      [scope.link.id, id(orderId)],
    );
    if (!row) missing();
    site(scope, row.document.siteId);
    return row.document;
  }

  public async get(actor: WorkspacePrincipal, key: OrderKey) {
    const scope = await this.sources.scope(actor, id(key.linkId));
    return this.load(this.db.manager, scope, key.orderId);
  }

  public async handover(actor: WorkspacePrincipal, key: HandoverKey): Promise<Handover> {
    const scope = await this.sources.scope(actor, id(key.linkId));
    const orderId = id(key.orderId);
    numberIn(key.fulfillmentVersion, 1, 2147483647);
    // Read the original accepted line, even if another fulfillment followed it.
    const [row] = await this.db.query<
      { result: CommerceOrder; event: OrderEvent; terms: string; currency: string }[]
    >(
      `SELECT c.result,c.event,t.snapshot->>'terms' AS terms,t.snapshot->>'currency' AS currency
       FROM commerce_commands c JOIN commerce_contracts t ON t.link_id=c.link_id
         AND t.version=(c.result->>'contractVersion')::int
       WHERE c.link_id=$1 AND c.order_id=$2 AND c.version=$3 AND c.event->>'action'='FULFILL'`,
      [scope.link.id, orderId, key.fulfillmentVersion],
    );
    if (!row) missing();
    const { result: order, event } = row;
    site(scope, order.siteId);
    const line = order.lines.find((item) => item.lineId === event.lineId);
    if (!line || !event.quantity) missing();
    const { name, code, unit, unitPriceMinor, depositMinor, returnPolicy } = line.entry;
    return {
      linkId: order.linkId,
      orderId,
      fulfillmentVersion: event.version,
      supplierId: order.supplierId,
      sellerId: order.sellerId,
      sellerName: scope.link.sellerName,
      supplierName: scope.link.supplierName,
      siteId: order.siteId,
      siteName: order.siteName,
      address: order.address,
      operationId: event.operationId,
      acceptedAt: event.at,
      acceptedBy: event.organizationId,
      lineId: line.lineId,
      direction: line.direction,
      name,
      code,
      unit,
      unitPriceMinor,
      depositMinor,
      returnPolicy,
      quantity: event.quantity,
      currency: row.currency,
      contractVersion: order.contractVersion,
      terms: row.terms,
      receipts: event.receipts,
    };
  }

  public async change(actor: WorkspacePrincipal, raw: OrderChange): Promise<CommerceOrder> {
    const c = changeInput(raw);
    return this.write<CommerceOrder>(actor, c, async (tx, scope) => {
      const value = await this.load(tx, scope, c.orderId, true);
      if (value.version !== c.version) fail(status.ABORTED, 'Order has changed');
      if (value.state === 'CANCELLED' || value.state === 'COMPLETED') conflict('Order is closed');
      const supplier = actor.tenantId === scope.link.supplierId;
      const event: OrderEvent = {
        operationId: c.operationId,
        organizationId: actor.tenantId,
        at: now(),
        version: value.version + 1,
        action: c.action,
        reason: c.reason,
        receipts: [],
      };
      if (c.action === 'CONFIRM') {
        if (!supplier) denied();
        if (value.state !== 'REQUESTED') conflict('Order already confirmed');
        const checked = await this.sources.catalog(
          actor,
          value.lines.map((line) => line.entry),
        );
        if (
          checked.some(
            (entry, i) =>
              entry.returnPolicy !== value.lines[i]?.entry.returnPolicy ||
              entry.unit !== value.lines[i]?.entry.unit,
          )
        ) {
          conflict('Catalog unit or return policy changed');
        }
        value.state = 'CONFIRMED';
        event.at = now();
        value.confirmedAt = event.at;
      } else if (c.action === 'CANCEL') {
        if (!supplier && (value.state !== 'REQUESTED' || value.requestedBy !== actor.tenantId))
          denied();
        value.state = 'CANCELLED';
      } else {
        await this.fulfill(actor, c, value, event);
      }
      value.version = event.version;
      await tx.query('UPDATE commerce_orders SET document=$3 WHERE link_id=$1 AND order_id=$2', [
        c.linkId,
        c.orderId,
        value,
      ]);
      return { value, event };
    });
  }

  private async fulfill(
    actor: WorkspacePrincipal,
    c: OrderChange,
    order: CommerceOrder,
    event: OrderEvent,
  ) {
    if (!order.confirmedAt) conflict('Confirm order first');
    const line = order.lines.find((l) => l.lineId === c.lineId);
    if (!line) missing();
    if (actor.tenantId !== (line.direction === 'DELIVERY' ? order.sellerId : order.supplierId))
      denied();
    event.lineId = line.lineId;
    let quantity: number;
    if (line.entry.kind === 'products') {
      check(c.quantity !== undefined);
      quantity = c.quantity;
    } else {
      check(c.receiptIds !== undefined);
      const receipts = await this.sources.receipts(actor, {
        linkId: order.linkId,
        siteId: order.siteId,
        operationIds: c.receiptIds,
      });
      const confirmed = Date.parse(order.confirmedAt);
      event.receipts = receipts.map((receipt): AppliedReceipt => {
        const accepted = Date.parse(receipt.occurredAt);
        if (
          receipt.typeId !== line.entryId ||
          receipt.returnPolicy !== line.entry.returnPolicy ||
          !Number.isFinite(accepted) ||
          accepted < confirmed
        )
          conflict('Receipt does not match the confirmed line');
        const days = line.direction === 'DELIVERY' ? line.entry.returnDays : undefined;
        return {
          ...receipt,
          dueAt: days ? new Date(accepted + days * 86400000).toISOString() : undefined,
        };
      });
      quantity = receipts.reduce((total, r) => total + r.quantity, 0);
    }
    if (quantity <= 0 || quantity > line.remaining) conflict('Quantity exceeds remaining line');
    line.fulfilled += quantity;
    line.remaining -= quantity;
    event.quantity = quantity;
    event.at = now();
    order.state = order.lines.every((row) => row.remaining === 0) ? 'COMPLETED' : 'PARTIAL';
  }

  public async billing(actor: WorkspacePrincipal, q: BillingRequest): Promise<BillingBatch> {
    const linkId = id(q.linkId),
      siteId = id(q.siteId);
    numberIn(q.contractVersion, 1, 2147483647);
    check(/^(0|[1-9][0-9]{0,18})$/.test(q.after) && BigInt(q.after) <= 9223372036854775807n);
    const scope = await this.sources.billingScope(actor, linkId, siteId);
    const [exists] = await this.db.query<{ version: number }[]>(
      'SELECT version FROM commerce_contracts WHERE link_id=$1 AND version=$2',
      [linkId, q.contractVersion],
    );
    if (!exists) missing();
    const rows = await this.db.query<
      { position: string; result: CommerceOrder; event: OrderEvent }[]
    >(
      `
     SELECT o.position::text AS position,c.result,c.event FROM commerce_billing_outbox o
     JOIN commerce_commands c USING(tenant_id,operation_id)
     WHERE o.link_id=$1 AND o.site_id=$2 AND o.contract_version=$3 AND o.position>$4
     ORDER BY o.position LIMIT 21`,
      [linkId, siteId, q.contractVersion, q.after],
    );
    const deliveries = rows.slice(0, 20).map(({ position, result, event }): BillingDelivery => {
      const line = result.lines.find((l) => l.lineId === event.lineId);
      if (!line || !event.quantity || line.direction !== 'DELIVERY')
        conflict('Invalid billing event');
      const { entry } = line;
      return {
        position,
        operationId: event.operationId,
        orderId: result.orderId,
        lineId: line.lineId,
        at: event.at,
        entryId: line.entryId,
        category: entry.kind === 'products' ? 'PRODUCT' : 'PACKAGING',
        quantity: event.quantity,
        unitPriceMinor: String(entry.unitPriceMinor),
        depositMinor: entry.depositMinor?.toString(),
        receipts: event.receipts
          .filter((r) => r.returnPolicy === 'RETURNABLE')
          .map((r) => ({ receiptId: r.operationId, itemId: r.itemId, dueAt: r.dueAt! })),
      };
    });
    return {
      supplierId: scope.supplierId,
      sellerId: scope.sellerId,
      linkState: scope.state,
      deliveries,
      more: rows.length > 20,
    };
  }

  public async orders(
    actor: WorkspacePrincipal,
    q: OrderQuery,
  ): Promise<CommercePage<CommerceOrder>> {
    page(q);
    const linkId = id(q.linkId);
    if (q.state !== undefined) check(orderStates.includes(q.state));
    const scope = await this.sources.scope(actor, linkId);
    const sites =
      q.siteId !== undefined ? [site(scope, id(q.siteId)).siteId] : scope.sites.map((s) => s.id);
    const [row] = await this.db.query<{ items: CommerceOrder[]; total: number }[]>(
      `
   WITH selected AS (SELECT * FROM commerce_orders WHERE link_id=$1 AND site_id=ANY($2::uuid[])
     AND ($3::text IS NULL OR document->>'state'=$3))
   SELECT (SELECT count(*)::int FROM selected) AS total,
     COALESCE((SELECT jsonb_agg(document ORDER BY created_at DESC,order_id) FROM
       (SELECT * FROM selected ORDER BY created_at DESC,order_id LIMIT $4 OFFSET $5) p),'[]'::jsonb) AS items`,
      [linkId, sites, q.state ?? null, q.limit, (q.page - 1) * q.limit],
    );
    return { ...row!, page: q.page, limit: q.limit };
  }

  public async events(actor: WorkspacePrincipal, q: EventQuery): Promise<CommercePage<OrderEvent>> {
    page(q);
    const order = await this.get(actor, q);
    const [row] = await this.db.query<{ items: OrderEvent[]; total: number }[]>(
      `
   SELECT (SELECT count(*)::int FROM commerce_commands WHERE link_id=$1 AND order_id=$2) AS total,
     COALESCE((SELECT jsonb_agg(event ORDER BY version) FROM
       (SELECT event,version FROM commerce_commands WHERE link_id=$1 AND order_id=$2 ORDER BY version LIMIT $3 OFFSET $4) p),'[]'::jsonb) AS items`,
      [order.linkId, order.orderId, q.limit, (q.page - 1) * q.limit],
    );
    return { ...row!, page: q.page, limit: q.limit };
  }
}
