import { join } from 'node:path';
import type { ReturnPolicy } from './registry';

export const commerceGrpc = {
  package: 'retcon.commerce.v1',
  service: 'CommerceService',
  protoPath: join(__dirname, '../proto/commerce/v1/commerce.proto'),
  metadataKey: 'retcon-commerce-context',
  issuer: 'retcon-bff',
  audience: 'retcon-commerce',
  contextTtlSeconds: 15,
} as const;
export const commerceRegistryContext = {
  metadataKey: 'retcon-commerce-registry',
  issuer: 'retcon-commerce',
  audience: 'retcon-registry-catalog',
  contextTtlSeconds: 15,
} as const;
export const commerceInventoryContext = {
  metadataKey: 'retcon-commerce-inventory',
  issuer: 'retcon-commerce',
  audience: 'retcon-inventory-receipts',
  contextTtlSeconds: 15,
} as const;

export const orderStates = ['REQUESTED', 'CONFIRMED', 'PARTIAL', 'COMPLETED', 'CANCELLED'] as const;
export const orderActions = ['CONFIRM', 'CANCEL', 'FULFILL'] as const;
export const directions = ['DELIVERY', 'PICKUP'] as const;
export const catalogKinds = ['products', 'container-types'] as const;
export const maxLines = 40;
export const maxReceipts = 100;
export type OrderState = (typeof orderStates)[number];
export type OrderAction = (typeof orderActions)[number];
export type Direction = (typeof directions)[number];

export interface CatalogInput {
  kind: (typeof catalogKinds)[number];
  entryId: string;
  unitPriceMinor: number;
  returnDays?: number;
  depositMinor?: number;
}
export interface CatalogItem extends CatalogInput {
  name: string;
  code: string;
  unit?: string;
  returnPolicy?: ReturnPolicy;
}
export interface PublishContract {
  linkId: string;
  operationId: string;
  expectedVersion: number;
  terms: string;
  catalog: CatalogInput[];
}
export interface ContractKey {
  linkId: string;
  version?: number;
}
export interface ContractSnapshot {
  linkId: string;
  supplierId: string;
  sellerId: string;
  version: number;
  effectiveAt: string;
  currency: 'KZT';
  terms: string;
  catalog: CatalogItem[];
}
export interface RequestLine {
  entryId: string;
  direction: Direction;
  quantity: number;
}
export interface CreateOrder {
  linkId: string;
  operationId: string;
  contractVersion: number;
  siteId: string;
  windowStart: string;
  windowEnd: string;
  lines: RequestLine[];
}
export interface OrderKey {
  linkId: string;
  orderId: string;
}
export interface OrderLine extends RequestLine {
  lineId: string;
  entry: CatalogItem;
  fulfilled: number;
  remaining: number;
}
export interface CommerceOrder extends OrderKey {
  supplierId: string;
  sellerId: string;
  requestedBy: string;
  contractVersion: number;
  siteId: string;
  siteName: string;
  address: string;
  windowStart: string;
  windowEnd: string;
  version: number;
  state: OrderState;
  createdAt: string;
  confirmedAt?: string;
  lines: OrderLine[];
}
export interface OrderChange extends OrderKey {
  operationId: string;
  version: number;
  action: OrderAction;
  lineId?: string;
  quantity?: number;
  receiptIds?: string[];
  reason?: string;
}
export interface ReceiptQuery {
  linkId: string;
  siteId: string;
  operationIds: string[];
}
export interface InventoryReceipt {
  operationId: string;
  itemId: string;
  typeId: string;
  quantity: number;
  returnPolicy: ReturnPolicy;
  occurredAt: string;
}
export interface AppliedReceipt extends InventoryReceipt {
  dueAt?: string;
}
export interface OrderEvent {
  operationId: string;
  organizationId: string;
  at: string;
  version: number;
  action: OrderAction | 'CREATE';
  lineId?: string;
  quantity?: number;
  reason?: string;
  receipts: AppliedReceipt[];
}
export interface CommercePageQuery {
  linkId: string;
  page: number;
  limit: number;
}
export interface OrderQuery extends CommercePageQuery {
  state?: OrderState;
  siteId?: string;
}
export type EventQuery = CommercePageQuery & OrderKey;
export interface CommercePage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
