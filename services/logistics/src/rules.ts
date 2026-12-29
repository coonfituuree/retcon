import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { maxCargo, maxOrders, maxStops, tripOperations } from '@retcon/contracts';
import type { FleetQuery, TripAction, TripPlan, VehicleWrite } from '@retcon/contracts';
import { isISO8601, isUUID } from 'class-validator';

export function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}
export function missing(): never {
  fail(status.NOT_FOUND, 'Logistics record unavailable');
}
export function denied(): never {
  fail(status.PERMISSION_DENIED, 'Access denied');
}
export function check(ok: unknown): asserts ok {
  if (!ok) fail(status.INVALID_ARGUMENT, 'Invalid logistics request');
}
export function ensure(ok: unknown): asserts ok {
  if (!ok) fail(status.FAILED_PRECONDITION, 'Logistics constraint failed');
}
export function current(version: number, expected?: number) {
  if (version !== expected) fail(status.ABORTED, 'Version changed');
}
export function id(value: string) {
  check(isUUID(value));
  return value.toLowerCase();
}
function numberIn(n: number, min = 1, max = 2147483646) {
  check(Number.isInteger(n) && n >= min && n <= max);
  return n;
}
function text(value: string | undefined, max = 500) {
  check(
    typeof value === 'string' &&
      value.trim().length &&
      value.length <= max &&
      !value.includes('\0'),
  );
  return value.trim();
}
function instant(value: string) {
  check(
    isISO8601(value, { strict: true, strictSeparator: true }) &&
      /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
      Number.isFinite(Date.parse(value)),
  );
  return new Date(value).toISOString();
}
export function page(q: FleetQuery) {
  numberIn(q.page, 1, 1000000);
  numberIn(q.limit, 1, 100);
  return (q.page - 1) * q.limit;
}
export function vehicle(raw: VehicleWrite): VehicleWrite {
  check(
    typeof raw.active === 'boolean' &&
      (raw.vehicleId === undefined) === (raw.version === undefined),
  );
  const plate = text(raw.plate, 32).toUpperCase().replace(/[\s-]/g, '');
  check(/^[\p{L}\p{N}]{2,24}$/u.test(plate));
  return {
    operationId: id(raw.operationId),
    vehicleId: raw.vehicleId === undefined ? undefined : id(raw.vehicleId),
    version: raw.version === undefined ? undefined : numberIn(raw.version),
    plate,
    active: raw.active,
    capacityGrams: numberIn(raw.capacityGrams),
    capacityCm3: numberIn(raw.capacityCm3),
  };
}
export function plan(raw: TripPlan): TripPlan {
  check(Array.isArray(raw.stops) && raw.stops.length > 0 && raw.stops.length <= maxStops);
  check((raw.tripId === undefined) === (raw.version === undefined));
  if (raw.tripId === undefined) check(raw.reason === undefined);
  const startsAt = instant(raw.startsAt),
    endsAt = instant(raw.endsAt);
  const lines = new Set<string>(),
    orders = new Set<string>();
  let last = Date.parse(startsAt) - 1;
  const stops = raw.stops.map((stop) => {
    check(
      stop && Array.isArray(stop.cargo) && stop.cargo.length > 0 && stop.cargo.length <= maxCargo,
    );
    const scheduledAt = instant(stop.scheduledAt);
    check(Date.parse(scheduledAt) > last && Date.parse(scheduledAt) < Date.parse(endsAt));
    last = Date.parse(scheduledAt);
    const cargo = stop.cargo.map((row) => {
      check(row);
      const lineId = id(row.lineId),
        orderId = id(row.orderId);
      check(!lines.has(lineId));
      lines.add(lineId);
      orders.add(orderId);
      check(lines.size <= maxCargo && orders.size <= maxOrders);
      return {
        lineId,
        orderId,
        planned: numberIn(row.planned, 1, 1000000),
        unitGrams: row.unitGrams === undefined ? undefined : numberIn(row.unitGrams, 1, 50000000),
        unitCm3: row.unitCm3 === undefined ? undefined : numberIn(row.unitCm3, 1, 50000000),
      };
    });
    return { linkId: id(stop.linkId), scheduledAt, cargo };
  });
  return {
    operationId: id(raw.operationId),
    tripId: raw.tripId === undefined ? undefined : id(raw.tripId),
    version: raw.version === undefined ? undefined : numberIn(raw.version),
    reason: raw.tripId === undefined ? undefined : text(raw.reason),
    vehicleId: id(raw.vehicleId),
    driverId: id(raw.driverId),
    startsAt,
    endsAt,
    stops,
  };
}
export function action(raw: TripAction): TripAction {
  const { action } = raw;
  check(tripOperations.includes(action));
  const quantities = raw.quantities ?? [],
    acceptances = raw.acceptances ?? [];
  check(
    Array.isArray(quantities) &&
      Array.isArray(acceptances) &&
      quantities.length <= maxCargo &&
      acceptances.length <= maxCargo,
  );
  check(!quantities.length || action === 'LOAD' || action === 'REPORT');
  check(!acceptances.length || action === 'RECONCILE');
  check(['ARRIVE', 'REPORT', 'RECONCILE'].includes(action) === (raw.stopId !== undefined));
  check(action !== 'CANCEL' || raw.reason !== undefined);
  const result: TripAction = {
    action,
    tripId: id(raw.tripId),
    operationId: id(raw.operationId),
    version: numberIn(raw.version),
    stopId: raw.stopId === undefined ? undefined : id(raw.stopId),
    reason: raw.reason === undefined ? undefined : text(raw.reason),
    quantities: quantities.map((row) => ({
      lineId: id(row.lineId),
      quantity: numberIn(row.quantity, 0, 1000000),
    })),
    acceptances: acceptances.map((row) => ({
      orderId: id(row.orderId),
      version: numberIn(row.version, 2, 2147483647),
    })),
  };
  check(new Set(result.quantities.map((r) => r.lineId)).size === quantities.length);
  check(
    new Set(result.acceptances.map((r) => r.orderId + ':' + r.version)).size === acceptances.length,
  );
  return result;
}
