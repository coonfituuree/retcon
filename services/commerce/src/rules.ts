import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { catalogKinds, directions, maxLines, maxReceipts, orderActions } from '@retcon/contracts';
import type {
  CommercePageQuery,
  CreateOrder,
  OrderChange,
  PartnerLinkDetails,
  PublishContract,
} from '@retcon/contracts';
import { isISO8601, isUUID } from 'class-validator';

export function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}

export function check(condition: unknown): asserts condition {
  if (!condition) fail(status.INVALID_ARGUMENT, 'Invalid commerce fields');
}

export function conflict(message: string): never {
  fail(status.FAILED_PRECONDITION, message);
}

export function missing(): never {
  fail(status.NOT_FOUND, 'Commerce record unavailable');
}

export function denied(): never {
  fail(status.PERMISSION_DENIED, 'Commerce action not permitted');
}

export function id(value: string) {
  check(isUUID(value));
  return value.toLowerCase();
}

export function numberIn(n: number, min = 1, max = 2147483646) {
  check(Number.isInteger(n) && n >= min && n <= max);
  return n;
}

function text(value: string, max: number) {
  check(
    typeof value === 'string' &&
      value.trim().length > 0 &&
      value.length <= max &&
      !value.includes('\0'),
  );
  return value.trim();
}

function instant(value: string) {
  check(
    isISO8601(value, { strict: true, strictSeparator: true }) &&
      /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
      Number.isFinite(Date.parse(value)),
  );
  return new Date(value).toISOString();
}

export function page(q: CommercePageQuery) {
  numberIn(q.page, 1, 1000000);
  numberIn(q.limit, 1, 100);
}

export function site(scope: PartnerLinkDetails, siteId: string) {
  const row = scope.sites.find((s) => s.id === siteId);
  if (!row?.address) missing();
  return { siteId: row.id, siteName: row.name, address: row.address };
}

export function contractInput(raw: PublishContract): PublishContract {
  check(Array.isArray(raw.catalog) && raw.catalog.length > 0 && raw.catalog.length <= maxLines);
  const catalog = raw.catalog.map((row) => {
    check(row && catalogKinds.includes(row.kind));
    return {
      entryId: id(row.entryId),
      kind: row.kind,
      unitPriceMinor: numberIn(row.unitPriceMinor, 0),
      returnDays: row.returnDays === undefined ? undefined : numberIn(row.returnDays, 1, 3650),
      depositMinor: row.depositMinor === undefined ? undefined : numberIn(row.depositMinor, 0),
    };
  });
  check(new Set(catalog.map((row) => row.entryId)).size === catalog.length);
  return {
    linkId: id(raw.linkId),
    operationId: id(raw.operationId),
    expectedVersion: numberIn(raw.expectedVersion, 0),
    terms: text(raw.terms, 2000),
    catalog,
  };
}

export function orderInput(raw: CreateOrder): CreateOrder {
  check(Array.isArray(raw.lines) && raw.lines.length > 0 && raw.lines.length <= maxLines);
  const lines = raw.lines.map((line) => {
    check(line && directions.includes(line.direction));
    return {
      entryId: id(line.entryId),
      direction: line.direction,
      quantity: numberIn(line.quantity, 1, 1000000),
    };
  });
  check(new Set(lines.map((line) => line.direction + line.entryId)).size === lines.length);
  const windowStart = instant(raw.windowStart),
    windowEnd = instant(raw.windowEnd);
  check(Date.parse(windowStart) < Date.parse(windowEnd));
  return {
    linkId: id(raw.linkId),
    operationId: id(raw.operationId),
    contractVersion: numberIn(raw.contractVersion, 1, 2147483647),
    siteId: id(raw.siteId),
    windowStart,
    windowEnd,
    lines,
  };
}

export function changeInput(raw: OrderChange): OrderChange {
  check(orderActions.includes(raw.action));
  const result: OrderChange = {
    linkId: id(raw.linkId),
    orderId: id(raw.orderId),
    operationId: id(raw.operationId),
    version: numberIn(raw.version),
    action: raw.action,
  };
  const ids = raw.receiptIds ?? [];
  check(Array.isArray(ids) && ids.length <= maxReceipts);
  if (raw.action === 'FULFILL') {
    check(raw.reason === undefined && raw.lineId !== undefined);
    result.lineId = id(raw.lineId);
    if (ids.length) {
      check(raw.quantity === undefined);
      result.receiptIds = ids.map(id).sort();
      check(new Set(result.receiptIds).size === ids.length);
    } else {
      check(raw.quantity !== undefined);
      result.quantity = numberIn(raw.quantity, 1, 1000000);
    }
  } else {
    check(raw.lineId === undefined && raw.quantity === undefined && !ids.length);
    if (raw.action === 'CANCEL') {
      check(raw.reason !== undefined);
      result.reason = text(raw.reason, 500);
    } else check(raw.reason === undefined);
  }
  return result;
}
