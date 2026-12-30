import { join } from 'node:path';

export const trackingGrpc = {
  package: 'retcon.tracking.v1',
  service: 'TrackingService',
  protoPath: join(__dirname, '../proto/tracking/v1/tracking.proto'),
  metadataKey: 'retcon-tracking-context',
  issuer: 'retcon-bff',
  audience: 'retcon-tracking',
  contextTtlSeconds: 15,
} as const;
export const trackingLogisticsContext = {
  metadataKey: 'retcon-tracking-logistics',
  issuer: 'retcon-tracking',
  audience: 'retcon-logistics-tracking',
  contextTtlSeconds: 15,
} as const;
export const trackingActions = ['START', 'SHARE', 'HIDE', 'STOP'] as const;
export type TrackingAction = (typeof trackingActions)[number];
export type PositionQuality = 'VALID' | 'INACCURATE' | 'JUMP' | 'LATE';
export type TrackingState = 'WAITING' | 'LIVE' | 'STALE' | 'ARRIVED';
export const maxPositionBatch = 50;

export interface TrackingLookup {
  tripId?: string;
  linkId?: string;
  orderId?: string;
  lineId?: string;
}

export interface TrackingScope {
  tripId: string;
  supplierId: string;
  driverId: string;
  plate: string;
  departedAt: string;
  stopId?: string;
  scheduledAt?: string;
  arrived: boolean;
  linkId?: string;
  sellerId?: string;
  siteId?: string;
  orders?: { orderId: string; lineId: string }[];
}

export interface SessionChange {
  version?: number;
  tripId: string;
  operationId: string;
  action: TrackingAction;
  deviceId: string;
  sessionId?: string;
  stopId?: string;
  estimatedArrivalAt?: string;
}

export interface SessionInfo {
  version: number;
  sessionId: string;
  startedAt: string;
  expiresAt: string;
  stoppedAt?: string;
  stopId?: string;
  sharedFrom?: string;
  sharedUntil?: string;
  estimatedArrivalAt?: string;
}

export interface PositionInput {
  sequence: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  observedAt: string;
}

export interface PositionBatch {
  tripId: string;
  sessionId: string;
  deviceId: string;
  points: PositionInput[];
}

export interface PositionResult {
  sequence: number;
  quality: PositionQuality;
  replay: boolean;
}

export interface BatchResult {
  items: PositionResult[];
}

export interface MapPosition {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  observedAt: string;
  receivedAt: string;
}

export interface PositionHistoryQuery {
  tripId: string;
  page: number;
  limit: number;
}

export interface PositionRecord {
  sessionId: string;
  sequence: number;
  quality: PositionQuality;
  point: MapPosition;
}

export interface PositionHistory {
  items: PositionRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface TrackingView {
  status: TrackingState;
  plate: string;
  position?: MapPosition;
  estimatedArrivalAt?: string;
  scheduledAt?: string;
  expiresAt?: string;
  asOf: string;
}

export interface ApproachKey {
  linkId: string;
  orderId: string;
  lineId?: string;
}

export interface ActiveTripKey {
  tripId: string;
}

export interface ApproachCheck extends ApproachKey {
  sourceId: string;
}
