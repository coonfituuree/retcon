import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import { conflictDecisions, conflictStates, maxSyncBatch } from '@retcon/contracts';
import type {
  ConflictDetail,
  ConflictQuery,
  ConflictSummary,
  InventoryCommand,
  InventoryPage,
  OperationResult,
  Resolution,
  ResolveRequest,
  SyncRequest,
  SyncResponse,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { isISO8601, isUUID } from 'class-validator';
import { DataSource, QueryFailedError } from 'typeorm';
import { DirectoryClient } from '../directory.client';
import { InventoryService } from '../inventory.service';
import { denied, fail, missing } from '../movement';
import { lookup, resultOf, rpcCode } from './operations';

function invalid(): never {
  fail(status.INVALID_ARGUMENT, 'Invalid synchronization request');
}

function offlineFailure(operationId: string, error: unknown): OperationResult {
  if (
    error instanceof QueryFailedError &&
    'code' in error.driverError &&
    ['40001', '40P01', '55P03', '57014'].includes(String(error.driverError.code))
  ) {
    return { operationId, status: 'RETRY', reasonCode: 'UNAVAILABLE' };
  }
  switch (rpcCode(error)) {
    case status.INVALID_ARGUMENT:
      return { operationId, status: 'REJECTED', reasonCode: 'INVALID_COMMAND' };
    case status.ALREADY_EXISTS:
      return { operationId, status: 'REJECTED', reasonCode: 'ID_REUSED' };
    case status.PERMISSION_DENIED:
      return { operationId, status: 'REJECTED', reasonCode: 'FORBIDDEN' };
    case status.NOT_FOUND:
      return { operationId, status: 'REJECTED', reasonCode: 'NOT_FOUND' };
    case status.UNAVAILABLE:
    case status.DEADLINE_EXCEEDED:
      return { operationId, status: 'RETRY', reasonCode: 'UNAVAILABLE' };
    default:
      throw error;
  }
}

@Injectable()
export class SyncService {
  public constructor(
    private readonly db: DataSource,
    private readonly inventory: InventoryService,
    private readonly directory: DirectoryClient,
  ) {}

  public async batch(actor: WorkspacePrincipal, input: SyncRequest): Promise<SyncResponse> {
    if (actor.role === 'AUDITOR') denied();
    const { operations, deviceId } = input;
    if (
      !isUUID(deviceId) ||
      !Array.isArray(operations) ||
      operations.length === 0 ||
      operations.length > maxSyncBatch
    )
      invalid();
    for (const entry of operations) {
      if (
        !isUUID(entry?.command?.operationId) ||
        !isISO8601(entry.observedAt, { strict: true, strictSeparator: true }) ||
        !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(entry.observedAt) ||
        !Number.isFinite(Date.parse(entry.observedAt)) ||
        entry.observedAt.startsWith('0000')
      )
        invalid();
    }
    const receivedAt = new Date().toISOString();
    const stopAt = Date.now() + 8000;
    const results: OperationResult[] = [];
    const blocked = new Map<string, number>();
    for (const { command, observedAt } of operations) {
      const operationId = command.operationId.toLowerCase();
      const itemId = command.itemId?.toLowerCase();
      let result: OperationResult;
      if (Date.now() >= stopAt) {
        result = { operationId, status: 'RETRY', reasonCode: 'UNAVAILABLE' };
      } else {
        try {
          result = await this.inventory.submit(actor, command, {
            deviceId,
            observedAt: new Date(observedAt).toISOString(),
            blockedByVersion: itemId ? blocked.get(itemId) : undefined,
            receivedAt,
          });
        } catch (error) {
          result = offlineFailure(operationId, error);
        }
      }
      results.push(result);
      if (itemId && result.status !== 'APPLIED')
        blocked.set(itemId, Math.min(command.version ?? 0, blocked.get(itemId) ?? Infinity));
    }
    return { results };
  }

  public async operation(actor: WorkspacePrincipal, id: string): Promise<OperationResult> {
    if (!isUUID(id)) invalid();
    const saved = await lookup(this.db.manager, actor.tenantId, id);
    if (!saved || (actor.role === 'OPERATOR' && saved.actorId !== actor.sub)) missing();
    await this.verifyPartner(actor, saved.command);
    return resultOf(saved);
  }

  private async verifyPartner(actor: WorkspacePrincipal, command: InventoryCommand) {
    if (!command.linkId) return;
    const scope = await this.directory.scope(actor, command.linkId, command.siteId);
    const seller = command.action === 'RECEIVE' || command.action === 'HAND_OVER';
    if (seller !== scope.seller) missing();
  }

  public async conflicts(
    actor: WorkspacePrincipal,
    q: ConflictQuery,
  ): Promise<InventoryPage<ConflictSummary>> {
    if (actor.role === 'OPERATOR') denied();
    const { state, page, limit, itemId } = q;
    if (
      !conflictStates.includes(state) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (itemId !== undefined && !isUUID(itemId))
    )
      invalid();
    const filters = [actor.tenantId, state === 'OPEN', itemId ?? null];
    // Authorize distinct links in batches before counting and paginating. Unlinked warehouse
    // commands stay visible even when an unrelated partner relationship ends.
    const candidates = `
      FROM inventory_operations o LEFT JOIN inventory_resolutions r USING (tenant_id,conflict_id)
      WHERE o.tenant_id=$1 AND o.conflict_id IS NOT NULL
      AND (r.conflict_id IS NULL)=$2 AND ($3::uuid IS NULL OR (o.command->>'itemId')::uuid=$3)`;
    const links = await this.db.query<{ id: string }[]>(
      `SELECT DISTINCT o.command->>'linkId' AS id ${candidates}
       AND o.command->>'linkId' IS NOT NULL`,
      filters,
    );
    const active = await this.directory.activeLinks(
      actor,
      links.map((link) => link.id),
    );
    const [result] = await this.db.query<{ total: number; items: ConflictSummary[] }[]>(
      `
    WITH queue AS (
      SELECT o.received_at,o.conflict_id,${summary} AS summary
      ${candidates}
      AND (o.command->>'linkId' IS NULL OR (o.command->>'linkId')::uuid=ANY($6::uuid[]))
    )
    SELECT (SELECT count(*)::int FROM queue) AS total,
      COALESCE((SELECT jsonb_agg(summary ORDER BY received_at DESC,conflict_id) FROM
        (SELECT * FROM queue ORDER BY received_at DESC,conflict_id LIMIT $4 OFFSET $5) p),'[]'::jsonb) AS items
   `,
      [...filters, limit, (page - 1) * limit, active],
    );
    return { page, limit, total: result!.total, items: result!.items };
  }

  public async conflict(actor: WorkspacePrincipal, id: string): Promise<ConflictDetail> {
    if (actor.role === 'OPERATOR') denied();
    if (!isUUID(id)) invalid();
    const [row] = await this.db.query<ConflictDetail[]>(
      `
    SELECT ${summary} AS summary,o.command,o.actual,o.received_at AS "receivedAt",
      o.device_id AS "deviceId",o.observed_at AS "observedAt",r.decision AS resolution
    FROM inventory_operations o LEFT JOIN inventory_resolutions r USING (tenant_id,conflict_id)
    WHERE o.tenant_id=$1 AND o.conflict_id=$2`,
      [actor.tenantId, id],
    );
    if (!row) missing();
    await this.verifyPartner(actor, row.command);
    return {
      ...row,
      receivedAt: new Date(row.receivedAt).toISOString(),
      observedAt: row.observedAt ? new Date(row.observedAt).toISOString() : undefined,
    };
  }

  public async resolve(actor: WorkspacePrincipal, input: ResolveRequest): Promise<Resolution> {
    if (actor.role !== 'ADMIN') denied();
    const { decision, reviewedVersion } = input;
    if (
      !isUUID(input.conflictId) ||
      !conflictDecisions.includes(decision) ||
      !input.reason?.trim() ||
      input.reason.length > 500 ||
      input.reason.includes('\0') ||
      (decision === 'REAPPLY'
        ? !Number.isInteger(reviewedVersion) ||
          reviewedVersion! < 1 ||
          reviewedVersion! > 2147483646
        : reviewedVersion !== undefined)
    )
      invalid();
    const conflictId = input.conflictId.toLowerCase();
    const reason = input.reason.trim();
    return this.db.transaction(async (tx) => {
      const key = [actor.tenantId, conflictId];
      const [row] = await tx.query<{ command: InventoryCommand }[]>(
        'SELECT command FROM inventory_operations WHERE tenant_id=$1 AND conflict_id=$2 FOR UPDATE',
        key,
      );
      if (!row) missing();
      await this.verifyPartner(actor, row.command);
      const [saved] = await tx.query<{ decision: Resolution }[]>(
        'SELECT decision FROM inventory_resolutions WHERE tenant_id=$1 AND conflict_id=$2',
        key,
      );
      if (saved) {
        const prior = saved.decision;
        if (
          prior.resolvedBy === actor.sub &&
          prior.decision === decision &&
          prior.reason === reason &&
          prior.reviewedVersion === reviewedVersion
        )
          return prior;
        fail(status.ALREADY_EXISTS, 'Conflict already resolved');
      }
      let appliedOperationId: string | undefined;
      if (decision === 'REAPPLY') {
        appliedOperationId = randomUUID();
        await this.inventory.submit(
          actor,
          { ...row.command, operationId: appliedOperationId, version: reviewedVersion },
          { receivedAt: new Date().toISOString() },
          tx,
        );
      }
      const resolution: Resolution = {
        decision,
        reason,
        conflictId,
        reviewedVersion,
        appliedOperationId,
        resolvedBy: actor.sub,
        resolvedAt: new Date().toISOString(),
      };
      await tx.query(
        `INSERT INTO inventory_resolutions(tenant_id,conflict_id,decision,applied_operation_id)
     VALUES($1,$2,$3,$4)`,
        [...key, resolution, appliedOperationId ?? null],
      );
      return resolution;
    });
  }
}

const summary = `jsonb_build_object(
 'conflictId',o.conflict_id,'operationId',o.operation_id,'itemId',o.command->>'itemId',
 'action',o.command->>'action','actorId',o.actor_id,'expectedVersion',o.command->'version',
 'actualVersion',o.outcome->'actualVersion','reasonCode',o.outcome->>'reasonCode',
 'recordedAt',o.outcome->>'recordedAt','state',CASE WHEN r.conflict_id IS NULL THEN 'OPEN' ELSE 'RESOLVED' END)`;
