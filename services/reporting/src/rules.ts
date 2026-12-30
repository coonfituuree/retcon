import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { isUUID, isISO8601 } from 'class-validator';
import type { ReportPeriod } from '@retcon/contracts';

export function check(ok: unknown): asserts ok {
  if (!ok)
    throw new RpcException({
      code: status.INVALID_ARGUMENT,
      message: 'Invalid report scope or workload',
    });
}
export function consistent(ok: unknown): asserts ok {
  if (!ok)
    throw new RpcException({
      code: status.FAILED_PRECONDITION,
      message: 'Inconsistent report facts',
    });
}
export function id(value: string) {
  check(isUUID(value));
  return value.toLowerCase();
}
export function version(value: number) {
  check(Number.isInteger(value) && value > 0 && value <= 2147483647);
  return value;
}
export function time(raw: string) {
  check(
    isISO8601(raw, { strict: true, strictSeparator: true }) &&
      /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(raw) &&
      Number.isFinite(Date.parse(raw)),
  );
  return new Date(raw).toISOString();
}
export function period(raw: ReportPeriod): ReportPeriod {
  const from = time(raw.from),
    to = time(raw.to);
  check(from < to && Date.parse(to) <= Date.now());
  return { from, to, linkId: id(raw.linkId), siteId: id(raw.siteId) };
}
