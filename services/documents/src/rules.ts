import { createHash } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { isUUID } from 'class-validator';
import { documentActions, maxEvidenceBytes } from '@retcon/contracts';
import type { DocumentCommand, DocumentOrder, HandoverKey, EvidenceFile } from '@retcon/contracts';

export function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}
export function check(value: unknown): asserts value {
  if (!value) fail(status.INVALID_ARGUMENT, 'Invalid document input');
}
export function missing(): never {
  fail(status.NOT_FOUND, 'Document unavailable');
}
export function denied(): never {
  fail(status.PERMISSION_DENIED, 'Document action denied');
}
export function positive(value: number, max = 2147483647) {
  check(Number.isInteger(value) && value > 0 && value <= max);
  return value;
}
function id(raw: string) {
  check(isUUID(raw));
  return raw.toLowerCase();
}
export function orderKey(raw: DocumentOrder) {
  return { linkId: id(raw.linkId), orderId: id(raw.orderId) };
}
export function key(raw: HandoverKey) {
  return { ...orderKey(raw), fulfillmentVersion: positive(raw.fulfillmentVersion) };
}

export function digest(data: Buffer) {
  return createHash('sha256').update(data).digest('hex');
}
function attachment(value: string): EvidenceFile {
  check(typeof value === 'string' && value.length <= 4 * Math.ceil(maxEvidenceBytes / 3));
  const data = Buffer.from(value, 'base64');
  check(data.length >= 32 && data.length <= maxEvidenceBytes && data.toString('base64') === value);
  const png =
    data.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
    data.subarray(-12).toString('hex') === '0000000049454e44ae426082';
  const jpeg =
    data.subarray(0, 3).toString('hex') === 'ffd8ff' &&
    data.subarray(-2).toString('hex') === 'ffd9';
  check(png || jpeg);
  return {
    data,
    info: { mediaType: png ? 'image/png' : 'image/jpeg', size: data.length, sha256: digest(data) },
  };
}
export function command(raw: DocumentCommand) {
  const { action, version, declaredQuantity } = raw;
  check(documentActions.includes(action));
  check(action === 'ISSUE' ? version === 0 : positive(version, 249));
  const note = raw.note?.trim();
  if (raw.note !== undefined) check(note && note.length <= 1500 && !note.includes('\0'));
  if (action === 'DISPUTE' || action === 'CORRECT') check(note);
  if (declaredQuantity !== undefined) {
    check(
      action === 'CORRECT' &&
        Number.isInteger(declaredQuantity) &&
        declaredQuantity >= 0 &&
        declaredQuantity <= 1000000,
    );
  }
  const file = raw.evidenceBase64 === undefined ? undefined : attachment(raw.evidenceBase64);
  return {
    file,
    request: {
      ...key(raw),
      operationId: id(raw.operationId),
      version,
      action,
      note,
      declaredQuantity,
      evidence: file?.info,
    },
  };
}
