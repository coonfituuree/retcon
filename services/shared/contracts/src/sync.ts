import type { InventoryAction, InventoryCommand, InventoryItem, Movement } from './inventory';

export const maxSyncBatch = 20;
export const conflictStates = ['OPEN', 'RESOLVED'] as const;
export const conflictDecisions = ['DISMISS', 'REAPPLY'] as const;
export interface Observation {
  observedAt: string;
  command: InventoryCommand;
}
export interface SyncRequest {
  deviceId: string;
  operations: Observation[];
}
export interface SyncResponse {
  results: OperationResult[];
}
export interface OperationKey {
  operationId: string;
}
export type ConflictReason = 'STALE_VERSION' | 'INVALID_TRANSITION';
export interface OperationResult extends OperationKey {
  status: 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'RETRY';
  recordedAt?: string;
  reasonCode?:
    | ConflictReason
    | 'PREVIOUS_FAILED'
    | 'ID_REUSED'
    | 'FORBIDDEN'
    | 'UNAVAILABLE'
    | 'INVALID_COMMAND'
    | 'NOT_FOUND'
    | 'DIRECTORY_CONSTRAINT';
  conflictId?: string;
  resultingVersion?: number;
  actualVersion?: number;
  movement?: Movement;
}
export interface ConflictKey {
  conflictId: string;
}
export interface ConflictQuery {
  state: (typeof conflictStates)[number];
  page: number;
  limit: number;
  itemId?: string;
}
export interface ConflictSummary extends ConflictKey, OperationKey {
  itemId: string;
  action: InventoryAction;
  actorId: string;
  expectedVersion: number;
  actualVersion: number;
  reasonCode: ConflictReason;
  recordedAt: string;
  state: ConflictQuery['state'];
}
export interface ConflictDetail {
  summary: ConflictSummary;
  command: InventoryCommand;
  actual: InventoryItem;
  receivedAt: string;
  deviceId?: string;
  observedAt?: string;
  resolution?: Resolution;
}
export interface ResolveRequest extends ConflictKey {
  decision: (typeof conflictDecisions)[number];
  reason: string;
  reviewedVersion?: number;
}
export interface Resolution extends ResolveRequest {
  resolvedBy: string;
  resolvedAt: string;
  appliedOperationId?: string;
}
