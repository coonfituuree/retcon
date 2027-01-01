import { join } from 'node:path';
import type { PartnerAccess } from './partner-links';

export const settlementsGrpc = {
  package: 'retcon.settlements.v1',
  service: 'SettlementsService',
  protoPath: join(__dirname, '../proto/settlements/v1/settlements.proto'),
  metadataKey: 'retcon-settlements-context',
  issuer: 'retcon-bff',
  audience: 'retcon-settlements',
  contextTtlSeconds: 15,
} as const;
export const billingContext = {
  metadataKey: 'retcon-billing-context',
  issuer: 'retcon-settlements',
  audience: 'retcon-commerce-billing',
  contextTtlSeconds: 15,
} as const;
export const receiptStatusContext = {
  metadataKey: 'retcon-receipt-status',
  issuer: 'retcon-settlements',
  audience: 'retcon-inventory-status',
  contextTtlSeconds: 15,
} as const;

export const settlementActions = [
  'PAYMENT',
  'ALLOCATE',
  'REFUND',
  'REFUND_ADVANCE',
  'COMPENSATION',
  'ADJUST',
  'RELEASE',
  'OFFSET',
] as const;
export const paymentPurposes = ['CHARGE', 'DEPOSIT'] as const;
export const settlementViews = ['ENTRIES', 'CHARGES', 'PAYMENTS', 'DEPOSITS'] as const;
export type SettlementAction = (typeof settlementActions)[number];
export type PaymentPurpose = (typeof paymentPurposes)[number];
export type SettlementView = (typeof settlementViews)[number];
export type ChargeCategory = 'PRODUCT' | 'PACKAGING' | 'DAMAGE' | 'LOSS';
export type ReceiptState = 'OUTSTANDING' | 'LOST' | 'QUARANTINE' | 'DAMAGED' | 'READY';
export const maxAllocations = 100;
export const minorPattern = /^-?[1-9][0-9]{0,17}$/;

export interface SettlementScope {
  linkId: string;
  siteId: string;
  contractVersion: number;
}

export interface SettlementQuery extends SettlementScope {
  view: SettlementView;
  page: number;
  limit: number;
}

export interface Allocation {
  targetId: string;
  amountMinor: string;
}

export interface SettlementCommand extends SettlementScope {
  operationId: string;
  action: SettlementAction;
  purpose?: PaymentPurpose;
  amountMinor?: string;
  reference?: string;
  reason?: string;
  paymentId?: string;
  targetId?: string;
  allocations: Allocation[];
}

export interface SettlementEntry {
  id: string;
  postedAt: string;
  operationId: string;
  action: SettlementAction | 'DELIVERY';
  purpose?: PaymentPurpose;
  amountMinor?: string;
  reference?: string;
  reason?: string;
  paymentId?: string;
  targetId?: string;
  allocations: Allocation[];
  orderId?: string;
  lineId?: string;
  sourceAt?: string;
  entryId?: string;
  category?: ChargeCategory;
  quantity?: number;
  unitPriceMinor?: string;
  rateMinor?: string;
  receipts: DepositBasis[];
  evidenceId?: string;
}

export interface DepositBasis {
  receiptId: string;
  itemId: string;
  dueAt: string;
}

export interface ChargeRow {
  id: string;
  category: ChargeCategory;
  amountMinor: string;
  paidMinor: string;
  dueMinor: string;
  adjustmentMinor: string;
}

export interface PaymentRow {
  id: string;
  purpose: PaymentPurpose;
  reference: string;
  amountMinor: string;
  availableMinor: string;
}

export interface DepositRow {
  orderId: string;
  lineId: string;
  typeId: string;
  receiptId: string;
  itemId: string;
  dueAt: string;
  state: ReceiptState;
  rateMinor: string;
  receivedMinor: string;
  refundedMinor: string;
  offsetMinor: string;
  refundableMinor: string;
  securedMinor: string;
  heldMinor: string;
  pendingMinor: string;
  evidenceId: string;
  released: boolean;
}

export interface SettlementTotals {
  productDebtMinor: string;
  packagingDebtMinor: string;
  compensationDebtMinor: string;
  chargeAdvanceMinor: string;
  depositAdvanceMinor: string;
  depositPendingMinor: string;
  depositReceivedMinor: string;
  depositBalanceMinor: string;
  depositSecuredMinor: string;
  depositHeldMinor: string;
  depositRefundableMinor: string;
  depositRefundedMinor: string;
  depositOffsetMinor: string;
  outstanding: number;
  returned: number;
}

export interface Statement {
  linkState: PartnerAccess['state'];
  linkId: string;
  siteId: string;
  contractVersion: number;
  currency: 'KZT';
  totals: SettlementTotals;
  view: SettlementView;
  page: number;
  limit: number;
  total: number;
  entries: SettlementEntry[];
  charges: ChargeRow[];
  payments: PaymentRow[];
  deposits: DepositRow[];
}

export interface BillingRequest {
  linkId: string;
  siteId: string;
  contractVersion: number;
  after: string;
}

export interface BillingDelivery {
  position: string;
  operationId: string;
  orderId: string;
  lineId: string;
  at: string;
  entryId: string;
  category: ChargeCategory;
  quantity: number;
  unitPriceMinor: string;
  depositMinor?: string;
  receipts: DepositBasis[];
}

export interface BillingBatch {
  linkState: PartnerAccess['state'];
  supplierId: string;
  sellerId: string;
  deliveries: BillingDelivery[];
  more: boolean;
}

export interface ReceiptStatus {
  receiptId: string;
  state: ReceiptState;
  evidenceId: string;
}

export interface ReceiptStatuses {
  items: ReceiptStatus[];
}
