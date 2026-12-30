import { randomUUID } from 'node:crypto';
import type {
  Cargo,
  CommerceOrder,
  DriverInfo,
  LoadTotal,
  Payload,
  Trip,
  TripAction,
  TripPlan,
  TripStop,
  Vehicle,
} from '@retcon/contracts';
import { check, ensure, missing } from './rules';

function payload(trip: Trip, through: number): Payload {
  let grams = 0,
    volumeCm3 = 0,
    complete = true;
  for (const [index, stop] of trip.stops.entries()) {
    for (const row of stop.cargo) {
      const loaded = row.loaded ?? row.planned;
      const visited = index <= through;
      const quantity =
        row.direction === 'DELIVERY'
          ? loaded - (visited ? (row.actual ?? loaded) : 0)
          : visited
            ? (row.actual ?? row.planned)
            : 0;
      if (!quantity) continue;
      if (!row.unitGrams || !row.unitCm3) complete = false;
      grams += quantity * (row.unitGrams ?? 0);
      volumeCm3 += quantity * (row.unitCm3 ?? 0);
    }
  }
  return {
    grams,
    volumeCm3,
    complete,
    overloaded: grams > trip.vehicle.capacityGrams || volumeCm3 > trip.vehicle.capacityCm3,
  };
}

// An incomplete delivery stays aboard. Record the real outcome even if it creates an overload.
export function summarize(trip: Trip, enforce = false) {
  const totals = new Map<string, LoadTotal>();
  trip.initial = payload(trip, -1);
  if (enforce) ensure(!trip.initial.overloaded);
  for (const [index, stop] of trip.stops.entries()) {
    stop.after = payload(trip, index);
    if (enforce) ensure(!stop.after.overloaded);
    for (const line of stop.cargo) {
      const key = line.entryId + ':' + line.direction;
      const total = totals.get(key) ?? {
        entryId: line.entryId,
        name: line.name,
        direction: line.direction,
        planned: 0,
        loaded: 0,
        actual: 0,
        accepted: 0,
      };
      total.planned += line.planned;
      total.loaded += line.loaded ?? 0;
      total.actual += line.actual ?? 0;
      total.accepted += line.accepted ?? 0;
      totals.set(key, total);
    }
  }
  trip.totals = [...totals.values()];
}

export function buildTrip(
  input: TripPlan,
  vehicle: Vehicle,
  driver: DriverInfo,
  orders: Map<string, CommerceOrder>,
  previous?: Trip,
): Trip {
  const empty: Payload = { grams: 0, volumeCm3: 0, complete: true, overloaded: false };
  const stops = input.stops.map((stop): TripStop => {
    const first = orders.get(stop.cargo[0]!.orderId);
    if (!first) missing();
    let windowStart = first.windowStart,
      windowEnd = first.windowEnd;
    const cargo = stop.cargo.map((row): Cargo => {
      const order = orders.get(row.orderId);
      if (!order || order.linkId !== stop.linkId) missing();
      ensure(order.siteId === first.siteId && order.address === first.address);
      if (order.windowStart > windowStart) windowStart = order.windowStart;
      if (order.windowEnd < windowEnd) windowEnd = order.windowEnd;
      const line = order.lines.find((l) => l.lineId === row.lineId);
      if (!line) missing();
      ensure(row.planned <= line.remaining);
      return {
        ...row,
        orderVersion: order.version,
        entryId: line.entryId,
        name: line.entry.name,
        kind: line.entry.kind,
        unit: line.entry.unit,
        returnPolicy: line.entry.returnPolicy,
        direction: line.direction,
      };
    });
    ensure(stop.scheduledAt >= windowStart && stop.scheduledAt < windowEnd);
    return {
      stopId: randomUUID(),
      linkId: stop.linkId,
      sellerId: first.sellerId,
      siteId: first.siteId,
      siteName: first.siteName,
      address: first.address,
      scheduledAt: stop.scheduledAt,
      windowStart,
      windowEnd,
      status: 'PENDING',
      cargo,
      after: empty,
      acceptances: [],
    };
  });
  const trip: Trip = {
    tripId: previous?.tripId ?? randomUUID(),
    version: (previous?.version ?? 0) + 1,
    state: previous?.state ?? 'DRAFT',
    vehicle,
    ...driver,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    stops,
    initial: empty,
    totals: [],
  };
  summarize(trip, true);
  return trip;
}

export function verifyOrders(trip: Trip, orders: Map<string, CommerceOrder>) {
  for (const stop of trip.stops) {
    for (const row of stop.cargo) {
      const order = orders.get(row.orderId);
      if (!order || order.linkId !== stop.linkId || order.siteId !== stop.siteId) missing();
      const line = order.lines.find((l) => l.lineId === row.lineId);
      ensure(line && line.remaining >= row.planned);
      row.orderVersion = order.version;
    }
  }
}

function quantities(lines: Cargo[], command: TripAction, field: 'loaded' | 'actual') {
  const values = new Map(command.quantities.map((q) => [q.lineId, q.quantity]));
  check(lines.length === values.size);
  for (const line of lines) {
    const value = values.get(line.lineId);
    check(value !== undefined);
    ensure(value <= (line.loaded ?? line.planned));
    check(value === line.planned || command.reason);
    line[field] = value;
  }
}

export function nextStop(trip: Trip) {
  return trip.stops.find((stop) => stop.status === 'PENDING' || stop.status === 'CURRENT');
}

export function progress(trip: Trip, c: TripAction) {
  const now = new Date().toISOString();
  const next = nextStop(trip);
  switch (c.action) {
    case 'PLAN':
      ensure(trip.state === 'DRAFT');
      trip.state = 'PLANNED';
      break;
    case 'LOAD': {
      ensure(trip.state === 'PLANNED');
      const outbound = trip.stops.flatMap((s) => s.cargo).filter((l) => l.direction === 'DELIVERY');
      quantities(outbound, c, 'loaded');
      ensure(
        outbound.some((l) => l.loaded) ||
          trip.stops.some((s) => s.cargo.some((l) => l.direction === 'PICKUP')),
      );
      trip.state = 'LOADING';
      break;
    }
    case 'DEPART':
      ensure(trip.state === 'LOADING');
      trip.departedAt = now;
      trip.state = 'IN_TRANSIT';
      break;
    case 'ARRIVE':
      ensure(
        trip.state === 'IN_TRANSIT' &&
          next &&
          next.stopId === c.stopId &&
          next.status === 'PENDING',
      );
      next.arrivedAt = now;
      next.status = 'CURRENT';
      break;
    case 'REPORT':
      ensure(
        trip.state === 'IN_TRANSIT' &&
          next &&
          next.stopId === c.stopId &&
          next.status === 'CURRENT',
      );
      quantities(next.cargo, c, 'actual');
      next.status = next.cargo.every((l) => !l.actual)
        ? 'FAILED'
        : next.cargo.every((l) => l.actual === l.planned)
          ? 'COMPLETED'
          : 'PARTIAL';
      next.reportedAt = now;
      next.reason = c.reason;
      break;
    case 'FINISH':
      ensure(trip.state === 'IN_TRANSIT' && !next);
      trip.closedAt = now;
      trip.state = 'COMPLETED';
      break;
    case 'CANCEL':
      ensure(trip.state !== 'COMPLETED' && trip.state !== 'CANCELLED' && next);
      for (const stop of trip.stops) {
        if (stop.status === 'PENDING' || stop.status === 'CURRENT') {
          stop.status = 'CANCELLED';
          stop.reason = c.reason;
          for (const line of stop.cargo) line.actual = 0;
        }
      }
      trip.state = 'CANCELLED';
      trip.closedAt = now;
      break;
    case 'RECONCILE':
      break;
  }
  trip.version++;
  summarize(trip, ['LOAD', 'DEPART', 'PLAN'].includes(c.action));
}
