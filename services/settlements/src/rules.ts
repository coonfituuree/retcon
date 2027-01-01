import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import {
  maxAllocations,
  minorPattern,
  paymentPurposes,
  settlementActions,
  settlementViews,
} from '@retcon/contracts';
import type { SettlementCommand, SettlementScope, SettlementQuery } from '@retcon/contracts';
import { isUUID } from 'class-validator';

export function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}
export function missing(): never {
  fail(status.NOT_FOUND, 'Settlement record unavailable');
}
export function requireBalance(ok: unknown): asserts ok {
  if (!ok) fail(status.FAILED_PRECONDITION, 'Balance or receipt state does not permit posting');
}
function check(ok: unknown): asserts ok {
  if (!ok) fail(status.INVALID_ARGUMENT, 'Invalid settlement command');
}
function id(value: string) {
  check(isUUID(value));
  return value.toLowerCase();
}
function amount(s: string | undefined, signed = false) {
  check(typeof s === 'string' && minorPattern.test(s) && (signed || !s.startsWith('-')));
  return s;
}
function text(s: string | undefined, max: number) {
  check(typeof s === 'string' && s.trim().length > 0 && s.length <= max && !s.includes('\0'));
  return s.trim();
}
export function scope(input: SettlementScope): SettlementScope {
  const { contractVersion } = input;
  check(Number.isInteger(contractVersion) && contractVersion > 0 && contractVersion <= 2147483647);
  return { linkId: id(input.linkId), siteId: id(input.siteId), contractVersion };
}
export function query(input: SettlementQuery): SettlementQuery {
  const { page, limit, view } = input;
  check(
    Number.isInteger(page) &&
      page >= 1 &&
      page <= 1000000 &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= 100 &&
      settlementViews.includes(view),
  );
  return { ...scope(input), page, limit, view };
}

export function command(raw: SettlementCommand): SettlementCommand {
  const { action } = raw;
  check(settlementActions.includes(action));
  const allocations = raw.allocations ?? [];
  check(Array.isArray(allocations) && allocations.length <= maxAllocations);
  const c: SettlementCommand = {
    ...scope(raw),
    operationId: id(raw.operationId),
    action,
    allocations: allocations.map((row) => {
      check(row);
      return { targetId: id(row.targetId), amountMinor: amount(row.amountMinor) };
    }),
  };
  check(new Set(c.allocations.map((a) => a.targetId)).size === allocations.length);
  if (action === 'ALLOCATE' || action === 'REFUND') check(allocations.length > 0);
  else if (action !== 'PAYMENT') check(!allocations.length);
  if (action === 'PAYMENT') {
    check(raw.purpose !== undefined && paymentPurposes.includes(raw.purpose));
    c.purpose = raw.purpose;
  } else check(raw.purpose === undefined);
  if (action === 'PAYMENT' || action === 'REFUND' || action === 'REFUND_ADVANCE')
    c.reference = text(raw.reference, 120);
  else check(raw.reference === undefined);
  if (action === 'ALLOCATE' || action === 'REFUND_ADVANCE') {
    check(raw.paymentId !== undefined);
    c.paymentId = id(raw.paymentId);
  } else check(raw.paymentId === undefined);
  if (['COMPENSATION', 'ADJUST', 'OFFSET', 'RELEASE'].includes(action)) {
    check(raw.targetId !== undefined);
    c.targetId = id(raw.targetId);
    c.reason = text(raw.reason, 500);
  } else check(raw.reason === undefined && raw.targetId === undefined);
  if (['PAYMENT', 'COMPENSATION', 'ADJUST', 'OFFSET', 'REFUND_ADVANCE'].includes(action))
    c.amountMinor = amount(raw.amountMinor, action === 'ADJUST');
  else check(raw.amountMinor === undefined);
  return c;
}

// Check only new commands. An exact replay retains the original posting.
export function checkPosting(c: SettlementCommand, state: 'ACTIVE' | 'REVOKED') {
  if (state === 'ACTIVE') {
    requireBalance(c.action !== 'REFUND_ADVANCE');
    return;
  }
  // Closing partners can pay existing charges but cannot create new advances.
  if (c.action === 'PAYMENT') {
    requireBalance(
      c.purpose === 'CHARGE' &&
        c.allocations.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n) ===
          BigInt(c.amountMinor!),
    );
  }
  if (c.action === 'ADJUST') requireBalance(BigInt(c.amountMinor!) < 0n);
}
