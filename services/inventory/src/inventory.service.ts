import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import type {
  InventoryCommand,
  InventoryItem,
  Movement,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource } from 'typeorm';
import { DirectoryClient } from './directory.client';
import { denied, fail, missing, move, validateCommand } from './movement';

@Injectable()
export class InventoryService {
  public constructor(
    private readonly db: DataSource,
    private readonly directory: DirectoryClient,
  ) {}

  public async check() {
    await this.db.query('SELECT 1 FROM inventory_items, inventory_movements LIMIT 0');
    return { ready: true };
  }

  private async register(actor: WorkspacePrincipal, c: InventoryCommand): Promise<InventoryItem> {
    const [type] = await Promise.all([
      this.directory.entry(actor, 'container-types', c.typeId!),
      this.directory.entry(actor, 'sites', c.siteId!),
    ]);
    if (type.returnPolicy === 'RETURNABLE' && c.quantity !== 1)
      fail(status.INVALID_ARGUMENT, 'Serialized items require quantity one');
    return {
      id: randomUUID(),
      ownerId: actor.tenantId,
      typeId: c.typeId!,
      typeName: type.name,
      returnPolicy: type.returnPolicy!,
      quantity: c.quantity!,
      version: 1,
      siteId: c.siteId!,
      holder: 'WAREHOUSE',
      condition: 'READY',
      lifecycle: 'ACTIVE',
      disputed: false,
      outstanding: 0,
    };
  }

  public async execute(actor: WorkspacePrincipal, raw: InventoryCommand): Promise<Movement> {
    const c = validateCommand(actor, raw);
    const seller = c.action === 'RECEIVE' || c.action === 'HAND_OVER';
    // A partner must still be authorized even when replaying a saved response.
    const scope = c.linkId ? await this.directory.scope(actor, c.linkId, c.siteId) : undefined;
    if ((scope?.seller ?? false) !== seller) denied();
    const ownerId = scope?.ownerId ?? actor.tenantId;
    const command = JSON.stringify(c);
    return this.db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        actor.tenantId + ':' + c.operationId,
      ]);
      const [previous] = await tx.query<{ movement: Movement; matches: boolean }[]>(
        'SELECT movement,command=$3::jsonb AS matches FROM inventory_movements WHERE actor_tenant_id=$1 AND operation_id=$2',
        [actor.tenantId, c.operationId, command],
      );
      if (previous) {
        if (!previous.matches || previous.movement.actorId !== actor.sub)
          fail(status.ALREADY_EXISTS, 'Operation ID already used');
        return previous.movement;
      }

      let before: InventoryItem | undefined;
      let item: InventoryItem;
      if (c.action === 'REGISTER') {
        item = await this.register(actor, c);
        await tx.query('INSERT INTO inventory_items(owner_id,item_id,item) VALUES ($1,$2,$3)', [
          ownerId,
          item.id,
          item,
        ]);
      } else {
        if (c.siteId && !scope) await this.directory.entry(actor, 'sites', c.siteId);
        const [row] = await tx.query<{ item: InventoryItem }[]>(
          'SELECT item FROM inventory_items WHERE owner_id=$1 AND item_id=$2 FOR UPDATE',
          [ownerId, c.itemId],
        );
        if (!row) missing();
        before = row.item;
        if (seller && (before.linkId !== c.linkId || !scope?.siteIds.includes(before.siteId)))
          missing();
        if (before.version !== c.version) fail(status.ABORTED, 'Stale item version');
        item = move(before, c);
        await tx.query('UPDATE inventory_items SET item=$3 WHERE owner_id=$1 AND item_id=$2', [
          ownerId,
          item.id,
          item,
        ]);
      }
      const movement: Movement = {
        operationId: c.operationId,
        actorId: actor.sub,
        action: c.action,
        reason: c.reason,
        occurredAt: new Date().toISOString(),
        previousHolder: before?.holder,
        previousSiteId: before?.siteId,
        item,
      };
      // A completed return belongs to the former partner's history, without exposing the warehouse.
      const external = before?.linkId ? before : item;
      await tx.query(
        `INSERT INTO inventory_movements
      (actor_tenant_id,operation_id,owner_id,item_id,version,link_id,site_id,command,movement)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          actor.tenantId,
          c.operationId,
          ownerId,
          item.id,
          item.version,
          external.linkId ?? null,
          external.siteId,
          command,
          movement,
        ],
      );
      return movement;
    });
  }
}
