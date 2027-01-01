import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import type {
  InventoryCommand,
  InventoryItem,
  Movement,
  OperationResult,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { lookup, record, resultOf, rpcCode } from './sync/operations';
import type { Capture } from './sync/operations';
import { DirectoryClient } from './directory.client';
import { denied, fail, missing, move, validateCommand } from './movement';

@Injectable()
export class InventoryService {
  public constructor(
    private readonly db: DataSource,
    private readonly directory: DirectoryClient,
  ) {}

  public async check() {
    await this.db.query(
      'SELECT 1 FROM inventory_items, inventory_movements, inventory_operations, inventory_resolutions LIMIT 0',
    );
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
    const result = await this.submit(actor, raw);
    // The transaction must commit a conflict before the single-command API returns 409.
    if (result.movement) return result.movement;
    if (result.reasonCode === 'STALE_VERSION') fail(status.ABORTED, 'Stale item version');
    if (result.reasonCode === 'NOT_FOUND') missing();
    if (result.reasonCode === 'INVALID_COMMAND') fail(status.INVALID_ARGUMENT, 'Invalid command');
    fail(status.FAILED_PRECONDITION, 'Movement not applied');
  }

  public async submit(
    actor: WorkspacePrincipal,
    raw: InventoryCommand,
    capture: Capture = { receivedAt: new Date().toISOString() },
    reviewTx?: EntityManager,
  ): Promise<OperationResult> {
    const c = validateCommand(actor, raw);
    const run = async (tx: EntityManager): Promise<OperationResult> => {
      const { operationId } = c;
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        actor.tenantId + ':' + operationId,
      ]);
      const previous = await lookup(tx, actor.tenantId, operationId, c, capture);
      if (previous && (reviewTx || !previous.matches || previous.actorId !== actor.sub))
        fail(status.ALREADY_EXISTS, 'Operation ID already used');
      const seller = c.action === 'RECEIVE' || c.action === 'HAND_OVER';
      // Every cross-organization read, including a replay, requires current permission.
      const scope = c.linkId ? await this.directory.scope(actor, c.linkId, c.siteId) : undefined;
      if ((scope?.seller ?? false) !== seller) denied();
      if (previous) return resultOf(previous);
      // Later steps may assume a failed offline change already happened. Always honor a saved result first.
      if (
        c.version !== undefined &&
        capture.blockedByVersion !== undefined &&
        c.version > capture.blockedByVersion
      ) {
        return { operationId, status: 'RETRY', reasonCode: 'PREVIOUS_FAILED' };
      }
      const ownerId = scope?.ownerId ?? actor.tenantId;
      let before: InventoryItem | undefined;
      let item: InventoryItem;
      try {
        if (c.action === 'REGISTER') {
          item = await this.register(actor, c);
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
        }
      } catch (error) {
        // A failed reapplication leaves the original case open.
        if (reviewTx) throw error;
        const code = rpcCode(error);
        if (before && (code === status.ABORTED || code === status.FAILED_PRECONDITION)) {
          return record(
            tx,
            actor,
            c,
            capture,
            {
              operationId,
              status: 'CONFLICT',
              conflictId: randomUUID(),
              actualVersion: before.version,
              reasonCode: code === status.ABORTED ? 'STALE_VERSION' : 'INVALID_TRANSITION',
            },
            before,
          );
        }
        if (
          code === status.INVALID_ARGUMENT ||
          code === status.FAILED_PRECONDITION ||
          code === status.NOT_FOUND
        ) {
          return record(tx, actor, c, capture, {
            operationId,
            status: 'REJECTED',
            reasonCode:
              code === status.NOT_FOUND
                ? 'NOT_FOUND'
                : code === status.INVALID_ARGUMENT
                  ? 'INVALID_COMMAND'
                  : 'DIRECTORY_CONSTRAINT',
          });
        }
        throw error;
      }

      if (!before) {
        await tx.query('INSERT INTO inventory_items(owner_id,item_id,item) VALUES ($1,$2,$3)', [
          ownerId,
          item.id,
          item,
        ]);
      } else {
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
          c,
          movement,
        ],
      );
      return record(tx, actor, c, capture, {
        operationId,
        status: 'APPLIED',
        movement,
        resultingVersion: item.version,
      });
    };
    return reviewTx ? run(reviewTx) : this.db.transaction(run);
  }
}
