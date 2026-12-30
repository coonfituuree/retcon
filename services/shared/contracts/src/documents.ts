import { join } from 'node:path';

export const documentsGrpc = {
  package: 'retcon.documents.v1',
  service: 'DocumentsService',
  protoPath: join(__dirname, '../proto/documents/v1/documents.proto'),
  metadataKey: 'retcon-documents-context',
  issuer: 'retcon-bff',
  audience: 'retcon-documents',
  contextTtlSeconds: 15,
} as const;

export const documentsCommerceContext = {
  metadataKey: 'retcon-documents-commerce',
  issuer: 'retcon-documents',
  audience: 'retcon-commerce-from-documents',
  contextTtlSeconds: 15,
} as const;

export const documentActions = ['ISSUE', 'ACCEPT', 'DISPUTE', 'CORRECT'] as const;
export type DocumentAction = (typeof documentActions)[number];
export const maxEvidenceBytes = 180 * 1024;
export interface DocumentOrder {
  linkId: string;
  orderId: string;
}
export interface HandoverKey extends DocumentOrder {
  fulfillmentVersion: number;
}
export interface DocumentPageQuery extends DocumentOrder {
  page: number;
  limit: number;
}
export interface HandoverReceipt {
  operationId: string;
  itemId: string;
  quantity: number;
  dueAt?: string;
  occurredAt: string;
}
export interface Handover extends HandoverKey {
  supplierId: string;
  sellerId: string;
  supplierName: string;
  sellerName: string;
  siteId: string;
  siteName: string;
  address: string;
  operationId: string;
  acceptedAt: string;
  acceptedBy: string;
  lineId: string;
  direction: string;
  name: string;
  code: string;
  quantity: number;
  unit?: string;
  returnPolicy?: string;
  unitPriceMinor: number;
  depositMinor?: number;
  currency: string;
  contractVersion: number;
  terms: string;
  receipts: HandoverReceipt[];
}
export interface DocumentCommand extends HandoverKey {
  operationId: string;
  action: DocumentAction;
  version: number;
  note?: string;
  declaredQuantity?: number;
  evidenceBase64?: string;
}
export interface EvidenceInfo {
  mediaType: string;
  size: number;
  sha256: string;
}
export interface DocumentRevision {
  version: number;
  action: DocumentAction;
  authorId?: string;
  organizationId: string;
  at: string;
  note?: string;
  declaredQuantity: number;
  evidence?: EvidenceInfo;
}
export interface HandoverDocument {
  documentId: string;
  basis: Handover;
  version: number;
  state: string;
  revisions: DocumentRevision[];
}
export interface DocumentSummary {
  documentId: string;
  fulfillmentVersion: number;
  state: string;
  version: number;
  updatedAt: string;
}
export interface DocumentPage {
  items: DocumentSummary[];
  page: number;
  limit: number;
  total: number;
}
export interface EvidenceKey extends HandoverKey {
  version: number;
}
export interface EvidenceFile {
  data: Buffer;
  info: EvidenceInfo;
}
