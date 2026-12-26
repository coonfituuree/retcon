import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import { maxReceipts } from '@retcon/contracts';
import type {
  InventoryReceipt,
  ReceiptQuery,
  Balance,
  InventoryItem,
  InventoryPage,
  InventoryQuery,
  ItemKey,
  Movement,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { isUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { DirectoryClient } from './directory.client';
import { fail, missing } from './movement';

const balances = `SELECT
  item->>'typeId' AS "typeId",item->>'returnPolicy' AS "returnPolicy",
  item->>'siteId' AS "siteId",item->>'linkId' AS "linkId",
  item->>'holder' AS holder,item->>'lifecycle' AS lifecycle,item->>'condition' AS condition,
  SUM((item->>'quantity')::int) AS quantity,
  SUM(CASE WHEN item->>'holder'='WAREHOUSE' AND item->>'lifecycle'='ACTIVE' AND
    item->>'condition'='READY' AND NOT (item ? 'reservedLinkId') THEN (item->>'quantity')::int ELSE 0 END) AS available,
  SUM((item->>'outstanding')::int) AS outstanding,
  SUM(CASE WHEN (item->>'disputed')::boolean THEN 1 ELSE 0 END) AS disputed,
  SUM(CASE WHEN item ? 'reservedLinkId' THEN (item->>'quantity')::int ELSE 0 END) AS reserved
  FROM inventory_items`;

@Injectable()
export class InventoryQueries {
  public constructor(
    private readonly db: DataSource,
    private readonly directory: DirectoryClient,
  ) {}

  public async receipts(actor: WorkspacePrincipal, input: ReceiptQuery) {
    const { linkId, siteId, operationIds } = input;
    if (
      !isUUID(linkId) ||
      !isUUID(siteId) ||
      !Array.isArray(operationIds) ||
      operationIds.length < 1 ||
      operationIds.length > maxReceipts ||
      operationIds.some((id) => !isUUID(id))
    ) {
      fail(status.INVALID_ARGUMENT, 'Invalid receipt query');
    }
    const scope = await this.directory.scope(actor, linkId, siteId);
    // The site column retains the original partner site even after a warehouse return.
    const items = await this.db.query<InventoryReceipt[]>(
      `
    SELECT operation_id AS "operationId",item_id AS "itemId",movement->'item'->>'typeId' AS "typeId",
      (movement->'item'->>'quantity')::int AS quantity,movement->'item'->>'returnPolicy' AS "returnPolicy",
      movement->>'occurredAt' AS "occurredAt"
    FROM inventory_movements
    WHERE owner_id=$1 AND actor_tenant_id=$2 AND link_id=$3 AND site_id=$4
      AND operation_id=ANY($5::uuid[]) AND movement->>'action'=$6
    ORDER BY operation_id`,
      [
        scope.ownerId,
        actor.tenantId,
        linkId,
        siteId,
        operationIds,
        scope.seller ? 'RECEIVE' : 'ACCEPT_RETURN',
      ],
    );
    if (items.length !== operationIds.length) missing();
    return { items };
  }

  public async get(actor: WorkspacePrincipal, key: ItemKey) {
    if (!isUUID(key.itemId)) fail(status.INVALID_ARGUMENT, 'Invalid item ID');
    const page = await this.items(actor, { ...key, page: 1, limit: 1 });
    const item = page.items[0];
    if (!item) missing();
    return item;
  }

  public items(actor: WorkspacePrincipal, q: InventoryQuery) {
    return this.read<InventoryItem>(actor, q, 'items');
  }

  public balances(actor: WorkspacePrincipal, q: InventoryQuery) {
    return this.read<Balance>(actor, q, 'balances');
  }

  public movements(actor: WorkspacePrincipal, q: InventoryQuery) {
    return this.read<Movement>(actor, q, 'movements');
  }

  private async read<T>(
    actor: WorkspacePrincipal,
    q: InventoryQuery,
    view: 'items' | 'balances' | 'movements',
  ): Promise<InventoryPage<T>> {
    const { page, limit } = q;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      [q.itemId, q.linkId, q.typeId, q.siteId].some((id) => id !== undefined && !isUUID(id))
    )
      fail(status.INVALID_ARGUMENT, 'Invalid inventory filter');
    const linkId = q.linkId?.toLowerCase();
    const siteId = q.siteId?.toLowerCase();
    const scope = linkId ? await this.directory.scope(actor, linkId, siteId) : undefined;
    const history = view === 'movements';
    const params: unknown[] = [scope?.ownerId ?? actor.tenantId];
    const where = ['owner_id=$1'];
    const add = (column: string, value: unknown) => {
      params.push(value);
      where.push(column + '=$' + params.length);
    };
    if (q.itemId) add('item_id', q.itemId);
    if (q.typeId)
      add(history ? "movement->'item'->>'typeId'" : "item->>'typeId'", q.typeId.toLowerCase());
    if (linkId) add(history ? 'link_id' : "item->>'linkId'", linkId);
    const site = history ? 'site_id::text' : "item->>'siteId'";
    if (siteId) add(site, siteId);
    else if (scope) {
      params.push(scope.siteIds);
      where.push(site + ' = ANY($' + params.length + '::text[])');
    }

    let select = 'SELECT item_id,item FROM inventory_items';
    let value = 'item';
    let order = 'item_id';
    if (history) {
      select = 'SELECT sequence,movement FROM inventory_movements';
      order = 'sequence DESC';
      value = 'movement';
      if (scope?.seller) {
        value = `(CASE WHEN movement->'item'->>'holder'='WAREHOUSE' THEN movement #- '{item,siteId}' ELSE movement END)
        - 'reason' - 'actorId' - 'previousSiteId'`;
      }
    }
    if (view === 'balances') {
      select = balances;
      order = '1,2,3,4,5,6,7';
      value = 'to_jsonb(p)';
    }
    const group = view === 'balances' ? ' GROUP BY 1,2,3,4,5,6,7' : '';
    params.push(limit, (page - 1) * limit);
    const [result] = await this.db.query<{ items: T[]; total: number }[]>(
      `
    WITH filtered AS (${select} WHERE ${where.join(' AND ')}${group})
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT jsonb_agg(${value}) FROM
        (SELECT * FROM filtered ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}) p),'[]'::jsonb) AS items
    `,
      params,
    );
    return { page, limit, items: result!.items, total: result!.total };
  }
}
