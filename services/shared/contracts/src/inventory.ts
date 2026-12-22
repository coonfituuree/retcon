import { join } from 'node:path';
import {
  IsIn,
  IsInt,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  NotContains,
  ValidateIf,
} from 'class-validator';
import type { ReturnPolicy } from './registry';

export const inventoryGrpc = {
  package: 'retcon.inventory.v1',
  service: 'InventoryService',
  protoPath: join(__dirname, '../proto/inventory/v1/inventory.proto'),
  metadataKey: 'retcon-inventory-context',
  issuer: 'retcon-bff',
  audience: 'retcon-inventory',
  contextTtlSeconds: 15,
} as const;

export const inventoryRegistryContext = {
  metadataKey: 'retcon-inventory-registry',
  issuer: 'retcon-inventory',
  audience: 'retcon-registry-read',
  contextTtlSeconds: 15,
} as const;

export const inventoryActions = [
  'REGISTER',
  'TRANSFER',
  'RESERVE',
  'RELEASE',
  'DISPATCH',
  'CANCEL_DISPATCH',
  'RECEIVE',
  'HAND_OVER',
  'RECORD_PICKUP',
  'DISPUTE',
  'ACCEPT_RETURN',
  'INSPECT',
  'REPORT_LOSS',
  'RECOVER',
  'WRITE_OFF',
] as const;
export type InventoryAction = (typeof inventoryActions)[number];
export type Holder = 'WAREHOUSE' | 'OUTBOUND' | 'SELLER' | 'RETURNING';
export type ItemCondition = 'READY' | 'UNKNOWN' | 'DAMAGED' | 'QUARANTINE';
export type Lifecycle = 'ACTIVE' | 'LOST' | 'WRITTEN_OFF';

const supplied = (_: unknown, value: unknown) => value !== undefined;
export class InventoryCommand {
  @IsUUID() operationId!: string;
  @IsIn(inventoryActions) action!: InventoryAction;
  @ValidateIf(supplied) @IsUUID() itemId?: string;
  @ValidateIf(supplied) @IsInt() @Min(1) @Max(2147483646) version?: number;
  @ValidateIf(supplied) @IsUUID() typeId?: string;
  @ValidateIf(supplied) @IsUUID() siteId?: string;
  @ValidateIf(supplied) @IsUUID() linkId?: string;
  @ValidateIf(supplied) @IsInt() @Min(1) @Max(1000000) quantity?: number;
  @ValidateIf(supplied) @IsIn(['READY', 'DAMAGED']) condition?: 'READY' | 'DAMAGED';
  @ValidateIf(supplied) @Length(1, 500) @NotContains('\0') @Matches(/\S/) reason?: string;
}

export interface ItemKey {
  itemId: string;
  linkId?: string;
}
export interface InventoryQuery {
  page: number;
  limit: number;
  linkId?: string;
  siteId?: string;
  typeId?: string;
  itemId?: string;
}
export interface InventoryItem {
  id: string;
  ownerId: string;
  typeId: string;
  typeName: string;
  returnPolicy: ReturnPolicy;
  quantity: number;
  version: number;
  holder: Holder;
  siteId: string;
  linkId?: string;
  condition: ItemCondition;
  lifecycle: Lifecycle;
  reservedLinkId?: string;
  reservedSiteId?: string;
  disputed: boolean;
  outstanding: number;
}
export interface Movement {
  operationId: string;
  action: InventoryAction;
  occurredAt: string;
  actorId?: string;
  reason?: string;
  item: InventoryItem;
  previousSiteId?: string;
  previousHolder?: Holder;
}
export interface Balance {
  typeId: string;
  returnPolicy: ReturnPolicy;
  siteId: string;
  linkId?: string;
  holder: Holder;
  lifecycle: Lifecycle;
  condition: ItemCondition;
  quantity: number;
  available: number;
  outstanding: number;
  disputed: number;
  reserved: number;
}
export interface InventoryPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
