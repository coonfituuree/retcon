import { Injectable } from '@nestjs/common';
import { tripStates } from '@retcon/contracts';
import type {
  FleetPage,
  TrackingLookup,
  TrackingScope,
  FleetQuery,
  Trip,
  TripEvent,
  TripHistory,
  TripKey,
  TripPage,
  TripQuery,
  TripSummary,
  Vehicle,
  Visit,
  VisitPage,
  VisitQuery,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource } from 'typeorm';
import { nextStop } from './route';
import { LogisticsSources } from './logistics-sources';
import { check, denied, id, missing, page } from './rules';

@Injectable()
export class LogisticsQueries {
  public constructor(
    private readonly db: DataSource,
    private readonly sources: LogisticsSources,
  ) {}

  public async listVehicles(actor: WorkspacePrincipal, q: FleetQuery): Promise<FleetPage> {
    if (actor.role === 'OPERATOR') denied();
    const offset = page(q);
    const [result] = await this.db.query<{ items: Vehicle[]; total: number }[]>(
      `
    SELECT (SELECT count(*)::int FROM logistics_vehicles WHERE tenant_id=$1) AS total,
    COALESCE(jsonb_agg(vehicle ORDER BY plate),'[]'::jsonb) AS items
    FROM (SELECT vehicle,plate FROM logistics_vehicles WHERE tenant_id=$1 ORDER BY plate LIMIT $2 OFFSET $3) p`,
      [actor.tenantId, q.limit, offset],
    );
    return { ...result!, page: q.page, limit: q.limit };
  }

  public async getTrip(actor: WorkspacePrincipal, key: TripKey): Promise<Trip> {
    const [row] = await this.db.query<{ trip: Trip }[]>(
      `SELECT trip FROM logistics_trips WHERE tenant_id=$1 AND id=$2
    AND ($3::uuid IS NULL OR (driver_id=$3 AND state<>'DRAFT'))`,
      [actor.tenantId, id(key.tripId), actor.role === 'OPERATOR' ? actor.sub : null],
    );
    if (!row) missing();
    return row.trip;
  }

  public async listTrips(actor: WorkspacePrincipal, q: TripQuery): Promise<TripPage> {
    const offset = page(q);
    if (q.state !== undefined) check(tripStates.includes(q.state));
    const assigned = actor.role === 'OPERATOR';
    const driver = q.driverId === undefined ? null : id(q.driverId);
    if (assigned && driver && driver !== actor.sub) denied();
    const [result] = await this.db.query<{ total: number; items: TripSummary[] }[]>(
      `
    WITH visible AS (SELECT id,starts_at,state,trip FROM logistics_trips WHERE tenant_id=$1
      AND ($2::uuid IS NULL OR driver_id=$2) AND ($3::text IS NULL OR state=$3) AND (NOT $4::boolean OR state<>'DRAFT'))
    SELECT (SELECT count(*)::int FROM visible) AS total,
     COALESCE(jsonb_agg(jsonb_build_object('tripId',id,'version',trip->'version','state',state,
       'plate',trip->'vehicle'->>'plate','driverId',trip->>'driverId','startsAt',trip->>'startsAt',
       'endsAt',trip->>'endsAt','stopCount',jsonb_array_length(trip->'stops')) ORDER BY starts_at DESC,id),'[]'::jsonb) AS items
    FROM (SELECT * FROM visible ORDER BY starts_at DESC,id LIMIT $5 OFFSET $6) p`,
      [actor.tenantId, assigned ? actor.sub : driver, q.state ?? null, assigned, q.limit, offset],
    );
    return { ...result!, page: q.page, limit: q.limit };
  }

  public async tripHistoryLog(actor: WorkspacePrincipal, key: TripKey): Promise<TripHistory> {
    if (actor.role === 'OPERATOR') denied();
    const items = await this.db.query<{ event: TripEvent }[]>(
      'SELECT event FROM logistics_commands WHERE tenant_id=$1 AND trip_id=$2 ORDER BY version',
      [actor.tenantId, id(key.tripId)],
    );
    if (!items.length) missing();
    return { items: items.map((row) => row.event) };
  }

  // Return just the active leg to Tracking. Recheck Commerce access on every customer read.
  public async resolveTracking(
    actor: WorkspacePrincipal,
    key: TrackingLookup,
  ): Promise<TrackingScope> {
    let trip: Trip;
    let supplierId = actor.tenantId;
    if (key.tripId !== undefined) {
      check(key.linkId === undefined && key.orderId === undefined && key.lineId === undefined);
      trip = await this.getTrip(actor, { tripId: id(key.tripId) });
    } else {
      check(key.linkId !== undefined && key.orderId !== undefined);
      const order = await this.sources.order(actor, {
        linkId: id(key.linkId),
        orderId: id(key.orderId),
      });
      if (
        order.sellerId !== actor.tenantId ||
        (order.state !== 'CONFIRMED' && order.state !== 'PARTIAL')
      )
        missing();
      supplierId = order.supplierId;
      const lineId = key.lineId === undefined ? null : id(key.lineId);
      const rows = await this.db.query<{ trip: Trip }[]>(
        `
       SELECT t.trip FROM logistics_trips t WHERE t.tenant_id=$1 AND t.state='IN_TRANSIT'
        AND EXISTS (SELECT 1 FROM logistics_orders a WHERE a.tenant_id=t.tenant_id AND a.trip_id=t.id
          AND a.link_id=$2 AND a.order_id=$3 AND ($4::uuid IS NULL OR a.line_id=$4))`,
        [supplierId, order.linkId, order.orderId, lineId],
      );
      const candidates = rows.filter(({ trip }) => {
        const next = nextStop(trip);
        return (
          next &&
          next.linkId === order.linkId &&
          next.sellerId === actor.tenantId &&
          next.siteId === order.siteId &&
          next.cargo.some((c) => c.orderId === order.orderId && (!lineId || c.lineId === lineId))
        );
      });
      if (candidates.length !== 1) missing();
      trip = candidates[0]!.trip;
    }
    if (trip.state !== 'IN_TRANSIT' || !trip.departedAt) missing();
    const stop = nextStop(trip);
    return {
      tripId: trip.tripId,
      supplierId,
      driverId: trip.driverId,
      plate: trip.vehicle.plate,
      departedAt: trip.departedAt,
      stopId: stop?.stopId,
      scheduledAt: stop?.scheduledAt,
      arrived: stop?.status === 'CURRENT',
      linkId: stop?.linkId,
      sellerId: stop?.sellerId,
      siteId: stop?.siteId,
      orders: stop
        ? [
            ...new Map(
              stop.cargo.map(({ orderId, lineId }) => [orderId, { orderId, lineId }]),
            ).values(),
          ]
        : [],
    };
  }

  public async listVisits(actor: WorkspacePrincipal, q: VisitQuery): Promise<VisitPage> {
    const offset = page(q);
    const order = await this.sources.order(actor, { linkId: id(q.linkId), orderId: id(q.orderId) });
    if (order.sellerId !== actor.tenantId) denied();
    // Never expose the trip document, another order, stop numbers or driver identifiers.
    const [result] = await this.db.query<{ total: number; items: Visit[] }[]>(
      `
    WITH visits AS (
     SELECT t.id,t.trip->'vehicle'->>'plate' AS plate,s AS stop
     FROM logistics_trips t CROSS JOIN LATERAL jsonb_array_elements(t.trip->'stops') s
     WHERE t.tenant_id=$1 AND t.state<>'DRAFT'
       AND (t.state<>'CANCELLED' OR EXISTS (SELECT 1 FROM logistics_commands cmd
         WHERE cmd.tenant_id=t.tenant_id AND cmd.trip_id=t.id AND cmd.kind='PLAN'))
       AND (s->>'linkId')::uuid=$2::uuid AND s->>'sellerId'=$3
       AND s->>'siteId'=$4 AND EXISTS (SELECT 1 FROM logistics_orders a
       WHERE a.tenant_id=t.tenant_id AND a.trip_id=t.id AND a.stop_id=(s->>'stopId')::uuid
       AND a.link_id=$2::uuid AND a.order_id=$5::uuid))
    SELECT (SELECT count(*)::int FROM visits) AS total, COALESCE(jsonb_agg(
      jsonb_strip_nulls(jsonb_build_object('siteId',stop->>'siteId','status',stop->>'status','plate',plate,
        'scheduledAt',stop->>'scheduledAt','arrivedAt',stop->>'arrivedAt','reportedAt',stop->>'reportedAt',
        'cargo',(SELECT jsonb_agg(c) FROM jsonb_array_elements(stop->'cargo') c WHERE (c->>'orderId')::uuid=$5::uuid)))
        ORDER BY stop->>'scheduledAt' DESC,id),'[]'::jsonb) AS items
    FROM (SELECT * FROM visits ORDER BY stop->>'scheduledAt' DESC,id LIMIT $6 OFFSET $7) p`,
      [
        order.supplierId,
        order.linkId,
        actor.tenantId,
        order.siteId,
        order.orderId,
        q.limit,
        offset,
      ],
    );
    return { ...result!, page: q.page, limit: q.limit };
  }
}
