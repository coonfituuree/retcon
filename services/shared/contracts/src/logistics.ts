import { join } from 'node:path';
import type { Direction } from './commerce';
import type { ReturnPolicy } from './registry';

export const logisticsGrpc = {
  package: 'retcon.logistics.v1',
  service: 'LogisticsService',
  protoPath: join(__dirname, '../proto/logistics/v1/logistics.proto'),
  metadataKey: 'retcon-logistics-context',
  issuer: 'retcon-bff',
  audience: 'retcon-logistics',
  contextTtlSeconds: 15,
} as const;
export const logisticsCommerceContext = {
  metadataKey: 'retcon-logistics-commerce',
  issuer: 'retcon-logistics',
  audience: 'retcon-commerce-orders',
  contextTtlSeconds: 15,
} as const;
export const logisticsAuthContext = {
  metadataKey: 'retcon-logistics-auth',
  issuer: 'retcon-logistics',
  audience: 'retcon-auth-driver',
  contextTtlSeconds: 15,
} as const;
export const tripStates = [
  'DRAFT',
  'PLANNED',
  'LOADING',
  'IN_TRANSIT',
  'COMPLETED',
  'CANCELLED',
] as const;
export type TripState = (typeof tripStates)[number];
export const tripOperations = [
  'PLAN',
  'LOAD',
  'DEPART',
  'ARRIVE',
  'REPORT',
  'FINISH',
  'CANCEL',
  'RECONCILE',
] as const;
export type TripOperation = (typeof tripOperations)[number];
export type StopStatus = 'PENDING' | 'CURRENT' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CANCELLED';
export const maxStops = 20;
export const maxCargo = 100;
export const maxOrders = 20;
export interface DriverInfo {
  driverId: string;
  driverName?: string;
}

export interface VehicleWrite {
  operationId: string;
  vehicleId?: string;
  version?: number;
  plate: string;
  capacityGrams: number;
  capacityCm3: number;
  active: boolean;
}

export interface Vehicle {
  vehicleId: string;
  version: number;
  plate: string;
  capacityGrams: number;
  capacityCm3: number;
  active: boolean;
}

export interface FleetQuery {
  page: number;
  limit: number;
}

export interface FleetPage {
  items: Vehicle[];
  page: number;
  limit: number;
  total: number;
}

export interface CargoPlan {
  orderId: string;
  lineId: string;
  planned: number;
  unitGrams?: number;
  unitCm3?: number;
}

export interface StopPlan {
  linkId: string;
  scheduledAt: string;
  cargo: CargoPlan[];
}

export interface TripPlan {
  operationId: string;
  tripId?: string;
  version?: number;
  reason?: string;
  vehicleId: string;
  driverId: string;
  startsAt: string;
  endsAt: string;
  stops: StopPlan[];
}

export interface TripKey {
  tripId: string;
}

export interface ReportedQuantity {
  lineId: string;
  quantity: number;
}

export interface AcceptanceKey {
  orderId: string;
  version: number;
}

export interface TripAction {
  operationId: string;
  tripId: string;
  version: number;
  action: TripOperation;
  stopId?: string;
  reason?: string;
  quantities: ReportedQuantity[];
  acceptances: AcceptanceKey[];
}

export interface Cargo {
  orderId: string;
  lineId: string;
  planned: number;
  unitGrams?: number;
  unitCm3?: number;
  orderVersion: number;
  entryId: string;
  name: string;
  unit?: string;
  direction: Direction;
  kind: string;
  returnPolicy?: ReturnPolicy;
  loaded?: number;
  actual?: number;
  accepted?: number;
}

export interface Payload {
  grams: number;
  volumeCm3: number;
  complete: boolean;
  overloaded: boolean;
}

export interface TripStop {
  stopId: string;
  linkId: string;
  sellerId: string;
  siteId: string;
  siteName: string;
  address: string;
  scheduledAt: string;
  windowStart: string;
  windowEnd: string;
  status: StopStatus;
  cargo: Cargo[];
  arrivedAt?: string;
  reportedAt?: string;
  reason?: string;
  after: Payload;
  reconciledAt?: string;
  acceptances: AcceptanceKey[];
}

export interface LoadTotal {
  entryId: string;
  name: string;
  direction: Direction;
  planned: number;
  loaded: number;
  actual: number;
  accepted: number;
}

export interface Trip {
  tripId: string;
  version: number;
  state: TripState;
  vehicle: Vehicle;
  driverId: string;
  driverName?: string;
  startsAt: string;
  endsAt: string;
  departedAt?: string;
  closedAt?: string;
  stops: TripStop[];
  initial: Payload;
  totals: LoadTotal[];
}

export interface TripQuery {
  page: number;
  limit: number;
  state?: TripState;
  driverId?: string;
}

export interface TripSummary {
  tripId: string;
  version: number;
  state: TripState;
  plate: string;
  driverId: string;
  startsAt: string;
  endsAt: string;
  stopCount: number;
}

export interface TripPage {
  items: TripSummary[];
  page: number;
  limit: number;
  total: number;
}

export interface TripEvent {
  operationId: string;
  version: number;
  action: string;
  at: string;
  actorId: string;
  reason?: string;
  stopId?: string;
}

export interface TripHistory {
  items: TripEvent[];
}

export interface VisitQuery {
  linkId: string;
  orderId: string;
  page: number;
  limit: number;
}

export interface Visit {
  scheduledAt: string;
  siteId: string;
  status: StopStatus;
  plate: string;
  cargo: Cargo[];
  arrivedAt?: string;
  reportedAt?: string;
}

export interface VisitPage {
  items: Visit[];
  page: number;
  limit: number;
  total: number;
}
