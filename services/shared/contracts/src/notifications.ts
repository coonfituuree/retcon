import { join } from 'node:path';

export const notificationsGrpc = {
  package: 'retcon.notifications.v1',
  service: 'NotificationsService',
  protoPath: join(__dirname, '../proto/notifications/v1/notifications.proto'),
  metadataKey: 'retcon-notifications-context',
  issuer: 'retcon-bff',
  audience: 'retcon-notifications',
  contextTtlSeconds: 15,
} as const;

export const commerceNotificationsContext = {
  metadataKey: 'retcon-commerce-notifications',
  issuer: 'retcon-commerce',
  audience: 'retcon-notifications-from-commerce',
  contextTtlSeconds: 15,
} as const;

export const trackingNotificationsContext = {
  metadataKey: 'retcon-tracking-notifications',
  issuer: 'retcon-tracking',
  audience: 'retcon-notifications-from-tracking',
  contextTtlSeconds: 15,
} as const;

export const documentsNotificationsContext = {
  metadataKey: 'retcon-documents-notifications',
  issuer: 'retcon-documents',
  audience: 'retcon-notifications-from-documents',
  contextTtlSeconds: 15,
} as const;

export const notificationsInventoryContext = {
  metadataKey: 'retcon-notifications-inventory',
  issuer: 'retcon-notifications',
  audience: 'retcon-inventory-from-notifications',
  contextTtlSeconds: 15,
} as const;

export const notificationsRegistryContext = {
  metadataKey: 'retcon-notifications-registry',
  issuer: 'retcon-notifications',
  audience: 'retcon-registry-from-notifications',
  contextTtlSeconds: 15,
} as const;

export const notificationsTrackingContext = {
  metadataKey: 'retcon-notifications-tracking',
  issuer: 'retcon-notifications',
  audience: 'retcon-tracking-from-notifications',
  contextTtlSeconds: 15,
} as const;

export const noticeKinds = ['APPROACH', 'OVERDUE', 'APPROVAL', 'DISPUTE', 'ACCEPTED'] as const;
export type NoticeKind = (typeof noticeKinds)[number];
export interface NoticeEvent {
  kind: NoticeKind;
  linkId: string;
  siteId: string;
  orderId: string;
  recipientId: string;
  sourceId: string;
  at: string;
  expiresAt?: string;
  lineId?: string;
  fulfillmentVersion?: number;
  revision?: number;
}
export interface InboxQuery {
  linkId: string;
  limit: number;
  before?: string;
  unread?: boolean;
}
export interface Notice extends NoticeEvent {
  id: string;
  readAt?: string;
}
export interface InboxPage {
  items: Notice[];
  next?: string;
}
export interface NoticeKey {
  linkId: string;
  id: string;
}
export interface NoticeSettings {
  muted: NoticeKind[];
}
export interface NoticeAck {
  ok: boolean;
}
