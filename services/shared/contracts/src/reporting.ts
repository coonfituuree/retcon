import { join } from 'node:path';
import type { SettlementEntry, SettlementTotals } from './settlements';

export const reportingGrpc = {
  package: 'retcon.reporting.v1',
  service: 'ReportingService',
  protoPath: join(__dirname, '../proto/reporting/v1/reporting.proto'),
  metadataKey: 'retcon-reporting-context',
  issuer: 'retcon-bff',
  audience: 'retcon-reporting',
  contextTtlSeconds: 15,
} as const;

export const reportingInventoryContext = {
  issuer: 'retcon-reporting',
  audience: 'retcon-inventory-reports',
  metadataKey: 'retcon-reporting-inventory',
  contextTtlSeconds: 15,
} as const;
export const reportingSettlementsContext = {
  issuer: 'retcon-reporting',
  audience: 'retcon-settlements-reports',
  metadataKey: 'retcon-reporting-settlements',
  contextTtlSeconds: 15,
} as const;
export const reportingDocumentsContext = {
  issuer: 'retcon-reporting',
  audience: 'retcon-documents-reports',
  metadataKey: 'retcon-reporting-documents',
  contextTtlSeconds: 15,
} as const;

export interface SiteKey {
  linkId: string;
  siteId: string;
}
export interface ReportPeriod extends SiteKey {
  from: string;
  to: string;
}
export interface AccountPeriod extends ReportPeriod {
  contractVersion: number;
}
export interface StockFact {
  itemId: string;
  typeId: string;
  operationId: string;
  action: string;
  at: string;
  version: number;
  quantity: number;
  returnPolicy: string;
  outstanding: number;
  disputed: boolean;
  holder: string;
  lifecycle: string;
}
export interface StockFacts {
  asOf: string;
  items: StockFact[];
}
export interface OperationIds {
  operationIds: string[];
}
export interface TransferFact {
  operationId: string;
  itemId: string;
  siteId: string;
  version: number;
  observedAt?: string;
  receivedAt: string;
  status: string;
  reason?: string;
  conflictId?: string;
  decision?: string;
  resolvedAt?: string;
  appliedOperationId?: string;
  effects: number;
  deviceId?: string;
}
export interface TransferFacts {
  asOf: string;
  items: TransferFact[];
}
export interface ContainerRow {
  typeId: string;
  returnPolicy: string;
  opening: number;
  received: number;
  handedOver: number;
  returned: number;
  closing: number;
  disputed: number;
  returning: number;
  lost: number;
  over30Days: number;
  cycles: number;
  meanCycleHours?: number;
}
export interface ContainerReport extends ReportPeriod {
  asOf: string;
  items: ContainerRow[];
  movementCount: number;
}
export interface AccountBalance {
  productDebtMinor: string;
  packagingDebtMinor: string;
  compensationDebtMinor: string;
  chargeAdvanceMinor: string;
  depositAdvanceMinor: string;
  depositBalanceMinor: string;
}
export interface PostingSummary {
  action: string;
  purpose?: string;
  count: number;
  amountMinor: string;
  allocatedMinor: string;
}
export interface AgeBand {
  minDays: number;
  count: number;
  amountMinor: string;
}
export interface AccountReport extends AccountPeriod {
  asOf: string;
  currency: string;
  opening: AccountBalance;
  closing: AccountBalance;
  change: AccountBalance;
  activity: PostingSummary[];
  aging: AgeBand[];
  latePostings: number;
}
export interface AuditStep {
  at: string;
  source: string;
  action: string;
  id: string;
  itemId?: string;
  version?: number;
  quantity?: number;
  amountMinor?: string;
  note?: string;
  evidenceSha256?: string;
  organizationId?: string;
  actorId?: string;
}
export interface AuditReport {
  linkId: string;
  siteId: string;
  orderId: string;
  fulfillmentVersion: number;
  documentId: string;
  state: string;
  contractVersion: number;
  asOf: string;
  acceptedQuantity: number;
  declaredQuantity: number;
  steps: AuditStep[];
}
export interface TransferSample {
  operationId: string;
  itemId: string;
  siteId: string;
  version: number;
  observedAt: string;
  connected: boolean;
  attempts: number;
}
export interface ComparisonQuery {
  samples: TransferSample[];
}
export interface ComparisonRow extends TransferSample {
  captureToReceiptMs?: number;
  reviewMs?: number;
  online: string;
  lastWrite: string;
  actual: string;
  effects: number;
  conflictId?: string;
  decision?: string;
  resolvedAt?: string;
  receivedAt?: string;
  deviceId?: string;
  appliedOperationId?: string;
  reason?: string;
}
export interface ComparisonReport {
  asOf: string;
  intentions: number;
  attempts: number;
  onlineLost: number;
  onlineRejected: number;
  lastWriteHidden: number;
  missing: number;
  applied: number;
  rejected: number;
  conflicts: number;
  unresolved: number;
  duplicateEffects: number;
  reapplied: number;
  missingEffects: number;
  rows: ComparisonRow[];
}

export interface ReportJournal {
  entries: SettlementEntry[];
  totals: SettlementTotals;
  asOf: string;
}
