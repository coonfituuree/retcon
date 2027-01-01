import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import type {
  InventoryCommand,
  InventoryItem,
  Movement,
  OperationResult,
  WorkspacePrincipal,
} from '@retcon/contracts';
import type { EntityManager } from 'typeorm';
import { fail } from '../movement';

export interface Capture {
  receivedAt: string;
  deviceId?: string;
  observedAt?: string;
  blockedByVersion?: number;
}
export interface Saved {
  actorId: string;
  command: InventoryCommand;
  outcome: OperationResult;
  movement: Movement | null;
  matches: boolean;
}

export function rpcCode(error: unknown) {
  if (!(error instanceof RpcException)) return undefined;
  const payload = error.getError();
  return typeof payload === 'object' && 'code' in payload ? payload.code : undefined;
}

export async function lookup(
  tx: EntityManager,
  tenantId: string,
  operationId: string,
  command?: InventoryCommand,
  capture?: Capture,
) {
  const [row] = await tx.query<Saved[]>(
    `
   SELECT o.actor_id AS "actorId",o.command,o.outcome,m.movement,
     o.command=$3::jsonb
       AND o.device_id IS NOT DISTINCT FROM $4::uuid
       AND o.observed_at IS NOT DISTINCT FROM $5::timestamptz AS matches
   FROM inventory_operations o LEFT JOIN inventory_movements m
     ON m.actor_tenant_id=o.tenant_id AND m.operation_id=o.operation_id
   WHERE o.tenant_id=$1 AND o.operation_id=$2`,
    [
      tenantId,
      operationId,
      command ?? null,
      capture?.deviceId ?? null,
      capture?.observedAt ?? null,
    ],
  );
  return row;
}

export function resultOf(saved: Saved): OperationResult {
  if (saved.outcome.status === 'APPLIED' && !saved.movement)
    fail(status.INTERNAL, 'Missing movement');
  return { ...saved.outcome, movement: saved.movement ?? undefined };
}

export async function record(
  tx: EntityManager,
  actor: WorkspacePrincipal,
  c: InventoryCommand,
  capture: Capture,
  result: OperationResult,
  actual?: InventoryItem,
) {
  const { movement, ...summary } = result;
  const outcome = { ...summary, recordedAt: new Date().toISOString() };
  await tx.query(
    `INSERT INTO inventory_operations
 (tenant_id,operation_id,actor_id,device_id,observed_at,received_at,command,outcome,conflict_id,actual)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      actor.tenantId,
      c.operationId,
      actor.sub,
      capture.deviceId ?? null,
      capture.observedAt ?? null,
      capture.receivedAt,
      c,
      outcome,
      result.conflictId ?? null,
      actual ?? null,
    ],
  );
  return { ...outcome, movement };
}
