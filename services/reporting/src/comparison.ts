import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import type {
  TransferSample,
  TransferFacts,
  ComparisonReport,
  ComparisonRow,
} from '@retcon/contracts';
import { check, id, time, version } from './rules';

export function workload(raw: TransferSample[]) {
  check(Array.isArray(raw) && raw.length > 0 && raw.length <= 1000);
  const seen = new Set<string>();
  const versions = new Map<string, number>();
  return raw.map((sample) => {
    const { connected, attempts } = sample;
    const operationId = id(sample.operationId),
      itemId = id(sample.itemId);
    check(
      !seen.has(operationId) &&
        typeof connected === 'boolean' &&
        Number.isInteger(attempts) &&
        attempts >= 1 &&
        attempts <= 10000,
    );
    check(sample.version < 2147483647);
    check(!versions.has(itemId) || versions.get(itemId) === sample.version);
    seen.add(operationId);
    versions.set(itemId, sample.version);
    return {
      operationId,
      itemId,
      siteId: id(sample.siteId),
      version: version(sample.version),
      observedAt: time(sample.observedAt),
      connected,
      attempts,
    };
  });
}

export function compare(samples: TransferSample[], facts: TransferFacts): ComparisonReport {
  const recorded = new Map(facts.items.map((f) => [f.operationId, f]));
  const online = new Set<string>();
  const winners = new Map<string, TransferSample>();
  for (const sample of samples) {
    const winner = winners.get(sample.itemId);
    if (
      !winner ||
      sample.observedAt > winner.observedAt ||
      (sample.observedAt === winner.observedAt && sample.operationId > winner.operationId)
    )
      winners.set(sample.itemId, sample);
  }
  const rows: ComparisonRow[] = samples.map((sample) => {
    const fact = recorded.get(sample.operationId);
    if (
      fact &&
      (fact.itemId !== sample.itemId ||
        fact.siteId !== sample.siteId ||
        fact.version !== sample.version ||
        (fact.observedAt && fact.observedAt !== sample.observedAt))
    )
      throw new RpcException({
        code: status.ABORTED,
        message: 'Workload differs from inventory records',
      });
    const outcome = !sample.connected ? 'LOST' : online.has(sample.itemId) ? 'REJECTED' : 'APPLIED';
    if (sample.connected) online.add(sample.itemId);
    return {
      ...sample,
      online: outcome,
      lastWrite: winners.get(sample.itemId) === sample ? 'APPLIED' : 'HIDDEN',
      actual: fact?.status ?? 'UNRECORDED',
      effects: fact?.effects ?? 0,
      conflictId: fact?.conflictId,
      decision: fact?.decision,
      resolvedAt: fact?.resolvedAt,
      appliedOperationId: fact?.appliedOperationId,
      reason: fact?.reason,
      deviceId: fact?.deviceId,
      receivedAt: fact?.receivedAt,
      captureToReceiptMs: fact?.observedAt
        ? Date.parse(fact.receivedAt) - Date.parse(fact.observedAt)
        : undefined,
      reviewMs: fact?.resolvedAt
        ? Date.parse(fact.resolvedAt) - Date.parse(fact.receivedAt)
        : undefined,
    };
  });
  const count = (predicate: (row: ComparisonRow) => boolean) => rows.filter(predicate).length;
  return {
    asOf: facts.asOf,
    intentions: rows.length,
    attempts: rows.reduce((n, r) => n + r.attempts, 0),
    onlineLost: count((r) => r.online === 'LOST'),
    onlineRejected: count((r) => r.online === 'REJECTED'),
    lastWriteHidden: count((r) => r.lastWrite === 'HIDDEN'),
    missing: count((r) => r.actual === 'UNRECORDED'),
    applied: count((r) => r.actual === 'APPLIED'),
    rejected: count((r) => r.actual === 'REJECTED'),
    conflicts: count((r) => r.actual === 'CONFLICT'),
    unresolved: count((r) => r.actual === 'CONFLICT' && !r.decision),
    reapplied: count((r) => r.decision === 'REAPPLY'),
    missingEffects: count(
      (r) => (r.actual === 'APPLIED' || r.decision === 'REAPPLY') && r.effects === 0,
    ),
    duplicateEffects: rows.reduce((n, r) => n + Math.max(0, r.effects - 1), 0),
    rows,
  };
}
