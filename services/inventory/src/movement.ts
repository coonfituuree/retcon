import { status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { InventoryCommand } from '@retcon/contracts';
import type { InventoryAction, InventoryItem, WorkspacePrincipal } from '@retcon/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

export function fail(code: status, message: string): never {
  throw new RpcException({ code, message });
}
export function missing(): never {
  fail(status.NOT_FOUND, 'Inventory record unavailable');
}
export function denied(): never {
  fail(status.PERMISSION_DENIED, 'Inventory action not permitted');
}
function requireState(condition: unknown): asserts condition {
  if (!condition) fail(status.FAILED_PRECONDITION, 'Invalid item state');
}

const fields: Record<InventoryAction, (keyof InventoryCommand)[]> = {
  REGISTER: ['typeId', 'siteId', 'quantity'],
  TRANSFER: ['siteId'],
  RESERVE: ['linkId', 'siteId'],
  RELEASE: [],
  DISPATCH: ['linkId', 'siteId'],
  CANCEL_DISPATCH: ['siteId', 'reason'],
  RECEIVE: ['linkId'],
  HAND_OVER: ['linkId'],
  RECORD_PICKUP: ['reason'],
  DISPUTE: ['reason'],
  ACCEPT_RETURN: ['siteId'],
  INSPECT: ['condition'],
  REPORT_LOSS: ['reason'],
  RECOVER: ['reason'],
  WRITE_OFF: ['reason'],
};

export function validateCommand(actor: WorkspacePrincipal, raw: InventoryCommand) {
  const c = plainToInstance(InventoryCommand, raw);
  if (!c || validateSync(c, { whitelist: true, forbidNonWhitelisted: true }).length)
    fail(status.INVALID_ARGUMENT, 'Invalid movement');
  const required: (keyof InventoryCommand)[] = ['action', 'operationId', ...fields[c.action]];
  if (c.action !== 'REGISTER') required.push('itemId', 'version');
  for (const key of Object.keys(c) as (keyof InventoryCommand)[]) {
    if (c[key] !== undefined && !required.includes(key))
      fail(status.INVALID_ARGUMENT, 'Unexpected movement field');
  }
  if (required.some((key) => c[key] === undefined))
    fail(status.INVALID_ARGUMENT, 'Missing movement field');
  for (const key of ['operationId', 'typeId', 'itemId', 'linkId', 'siteId'] as const) {
    const value = c[key];
    if (value) c[key] = value.toLowerCase();
  }
  if (
    actor.role === 'AUDITOR' ||
    (actor.role !== 'ADMIN' && ['WRITE_OFF', 'RECOVER', 'RECORD_PICKUP'].includes(c.action))
  )
    denied();
  return c;
}

export function move(current: InventoryItem, c: InventoryCommand): InventoryItem {
  const item = { ...current };
  const warehouse = item.holder === 'WAREHOUSE';
  const free = warehouse && !item.reservedLinkId;
  const ready = item.condition === 'READY';
  const reusable = item.returnPolicy === 'RETURNABLE';
  const reservedHere = item.reservedLinkId === c.linkId && item.reservedSiteId === c.siteId;
  if (c.action === 'RECOVER') requireState(item.lifecycle === 'LOST');
  else requireState(item.lifecycle === 'ACTIVE');
  switch (c.action) {
    case 'RESERVE':
      requireState(free && ready);
      item.reservedLinkId = c.linkId;
      item.reservedSiteId = c.siteId;
      break;
    case 'RELEASE':
      requireState(warehouse && item.reservedLinkId);
      delete item.reservedLinkId;
      delete item.reservedSiteId;
      break;
    case 'TRANSFER':
      requireState(free && item.siteId !== c.siteId);
      item.siteId = c.siteId!;
      break;
    case 'DISPATCH':
      requireState(warehouse && ready && (free || reservedHere));
      delete item.reservedLinkId;
      delete item.reservedSiteId;
      item.holder = 'OUTBOUND';
      item.linkId = c.linkId;
      item.siteId = c.siteId!;
      break;
    case 'CANCEL_DISPATCH':
      requireState(item.holder === 'OUTBOUND');
      item.holder = 'WAREHOUSE';
      item.siteId = c.siteId!;
      delete item.linkId;
      break;
    case 'RECEIVE':
      requireState(item.holder === 'OUTBOUND');
      item.holder = 'SELLER';
      if (reusable) {
        item.condition = 'UNKNOWN';
        item.outstanding = 1;
      }
      break;
    case 'RECORD_PICKUP':
    case 'HAND_OVER':
      requireState(reusable && item.holder === 'SELLER');
      item.holder = 'RETURNING';
      break;
    case 'DISPUTE':
      requireState(item.holder === 'RETURNING' && !item.disputed);
      item.disputed = true;
      break;
    case 'ACCEPT_RETURN':
      requireState(reusable && item.holder === 'RETURNING');
      item.holder = 'WAREHOUSE';
      item.siteId = c.siteId!;
      delete item.linkId;
      item.disputed = false;
      item.outstanding = 0;
      item.condition = 'QUARANTINE';
      break;
    case 'INSPECT':
      requireState(free);
      item.condition = c.condition!;
      break;
    case 'REPORT_LOSS':
      requireState(!item.reservedLinkId && (reusable || item.holder !== 'SELLER'));
      item.lifecycle = 'LOST';
      break;
    case 'RECOVER':
      item.lifecycle = 'ACTIVE';
      if (warehouse) item.condition = 'QUARANTINE';
      break;
    case 'WRITE_OFF':
      requireState(free && item.condition === 'DAMAGED');
      item.lifecycle = 'WRITTEN_OFF';
      break;
    default:
      fail(status.INVALID_ARGUMENT, 'Invalid movement');
  }
  item.version++;
  return item;
}
