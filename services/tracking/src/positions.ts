import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { maxPositionBatch, trackingActions } from '@retcon/contracts';
import type {
  PositionBatch,
  PositionInput,
  PositionQuality,
  SessionChange,
} from '@retcon/contracts';
import { isISO8601, isUUID } from 'class-validator';

export function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}
export function missing(): never {
  fail(status.NOT_FOUND, 'Tracking unavailable');
}
export function check(test: unknown): asserts test {
  if (!test) fail(status.INVALID_ARGUMENT, 'Invalid tracking input');
}
export function ensure(test: unknown): asserts test {
  if (!test) fail(status.FAILED_PRECONDITION, 'Session or stop unavailable');
}
export function id(value: string) {
  check(isUUID(value));
  return value.toLowerCase();
}
function instant(value: string) {
  check(
    isISO8601(value, { strict: true, strictSeparator: true }) &&
      /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
      Number.isFinite(Date.parse(value)),
  );
  return new Date(value).toISOString();
}

export function validateSession(raw: SessionChange): SessionChange {
  const { action, version } = raw;
  check(trackingActions.includes(action));
  const input: SessionChange = {
    action,
    tripId: id(raw.tripId),
    deviceId: id(raw.deviceId),
    operationId: id(raw.operationId),
  };
  if (action === 'START') check(raw.sessionId === undefined && version === undefined);
  else {
    check(
      raw.sessionId !== undefined &&
        version !== undefined &&
        Number.isInteger(version) &&
        version > 0 &&
        version < 2147483647,
    );
    input.sessionId = id(raw.sessionId);
    input.version = version;
  }
  if (action === 'SHARE') {
    check(raw.stopId !== undefined);
    input.stopId = id(raw.stopId);
    if (raw.estimatedArrivalAt !== undefined)
      input.estimatedArrivalAt = instant(raw.estimatedArrivalAt);
  } else check(raw.estimatedArrivalAt === undefined && raw.stopId === undefined);
  return input;
}

export function validateBatch(raw: PositionBatch): PositionBatch {
  check(
    Array.isArray(raw.points) && raw.points.length > 0 && raw.points.length <= maxPositionBatch,
  );
  const points = raw.points.map((p) => {
    check(p && Number.isInteger(p.sequence) && p.sequence > 0 && p.sequence <= 2147483647);
    const { latitude, longitude, accuracyMeters, sequence } = p;
    check(
      Number.isFinite(latitude) &&
        Math.abs(latitude) <= 90 &&
        Number.isFinite(longitude) &&
        Math.abs(longitude) <= 180,
    );
    check(Number.isFinite(accuracyMeters) && accuracyMeters > 0 && accuracyMeters <= 100000);
    return { latitude, longitude, accuracyMeters, sequence, observedAt: instant(p.observedAt) };
  });
  check(new Set(points.map((p) => p.sequence)).size === points.length);
  return {
    tripId: id(raw.tripId),
    deviceId: id(raw.deviceId),
    sessionId: id(raw.sessionId),
    points,
  };
}

function distance(a: PositionInput, b: PositionInput) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.latitude - b.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((a.longitude - b.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function classify(point: PositionInput, last?: PositionInput): PositionQuality {
  if (point.accuracyMeters > 100) return 'INACCURATE';
  if (!last) return 'VALID';
  const seconds = (Date.parse(point.observedAt) - Date.parse(last.observedAt)) / 1000;
  if (seconds <= 0 || point.sequence <= last.sequence) return 'LATE';
  // Allow both uncertainty radii before applying the 180 km/h jump limit.
  if (distance(point, last) > seconds * 50 + point.accuracyMeters + last.accuracyMeters)
    return 'JUMP';
  return 'VALID';
}
