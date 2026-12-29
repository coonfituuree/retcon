import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import type {
  Trip,
  TripAction,
  TripEvent,
  TripPlan,
  Vehicle,
  VehicleWrite,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource, QueryFailedError } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { LogisticsSources } from './logistics-sources';
import { action, current, denied, ensure, fail, missing, plan, vehicle } from './rules';
import { buildTrip, progress, verifyOrders } from './route';

function dispatcher(actor: WorkspacePrincipal) {
  if (actor.role !== 'ADMIN') denied();
}

@Injectable()
export class LogisticsService {
  public constructor(
    private readonly db: DataSource,
    private readonly sources: LogisticsSources,
  ) {}

  public async check() {
    await this.db.query(
      'SELECT 1 FROM logistics_trips,logistics_commands,logistics_orders,logistics_vehicles,logistics_acceptances LIMIT 0',
    );
    return { ready: true };
  }

  // Serialize scheduling per supplier. Resource checks and reservation changes share the same lock.
  private async write<T extends Trip | Vehicle>(
    actor: WorkspacePrincipal,
    kind: string,
    c: VehicleWrite | TripPlan | TripAction,
    apply: (tx: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (actor.role === 'AUDITOR') denied();
    const { tenantId, sub } = actor;
    try {
      return await this.db.transaction(async (tx) => {
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [tenantId]);
        const [prior] = await tx.query<{ matches: boolean; result: T }[]>(
          `
    SELECT actor_id=$3 AND kind=$4 AND request=$5::jsonb AS matches,result FROM logistics_commands
    WHERE tenant_id=$1 AND operation_id=$2`,
          [tenantId, c.operationId, sub, kind, c],
        );
        if (prior) {
          if (!prior.matches) fail(status.ALREADY_EXISTS, 'Operation already used');
          if (actor.role === 'OPERATOR' && 'tripId' in prior.result)
            await this.readAssigned(tx, actor, prior.result.tripId);
          return prior.result;
        }
        const value = await apply(tx);
        const tripId = 'tripId' in value ? value.tripId : null;
        const event: TripEvent = {
          operationId: c.operationId,
          version: value.version,
          action: kind,
          at: new Date().toISOString(),
          actorId: sub,
          reason: 'reason' in c ? c.reason : undefined,
          stopId: 'stopId' in c ? c.stopId : undefined,
        };
        await tx.query(
          `INSERT INTO logistics_commands(tenant_id,operation_id,actor_id,kind,request,result,trip_id,version,event)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [tenantId, c.operationId, sub, kind, c, value, tripId, value.version, event],
        );
        return value;
      });
    } catch (error) {
      if (error instanceof QueryFailedError && 'code' in error.driverError) {
        if (error.driverError.code === '23505')
          fail(status.ALREADY_EXISTS, 'Registration, acceptance or line already used');
        if (error.driverError.code === '55P03') fail(status.UNAVAILABLE, 'Schedule busy');
      }
      throw error;
    }
  }

  private async readAssigned(tx: EntityManager, actor: WorkspacePrincipal, tripId: string) {
    const [row] = await tx.query<{ trip: Trip }[]>(
      'SELECT trip FROM logistics_trips WHERE tenant_id=$1 AND id=$2',
      [actor.tenantId, tripId],
    );
    if (!row || (actor.role === 'OPERATOR' && row.trip.driverId !== actor.sub)) missing();
    return row.trip;
  }

  private async getVehicle(tx: EntityManager, tenantId: string, vehicleId: string) {
    const [row] = await tx.query<{ vehicle: Vehicle }[]>(
      'SELECT vehicle FROM logistics_vehicles WHERE tenant_id=$1 AND id=$2',
      [tenantId, vehicleId],
    );
    if (!row) missing();
    return row.vehicle;
  }

  public saveVehicle(actor: WorkspacePrincipal, raw: VehicleWrite) {
    dispatcher(actor);
    const c = vehicle(raw);
    return this.write<Vehicle>(actor, 'VEHICLE', c, async (tx) => {
      const vehicleId = c.vehicleId ?? randomUUID();
      const v: Vehicle = {
        vehicleId,
        version: (c.version ?? 0) + 1,
        plate: c.plate,
        capacityGrams: c.capacityGrams,
        capacityCm3: c.capacityCm3,
        active: c.active,
      };
      if (c.vehicleId) {
        const prev = await this.getVehicle(tx, actor.tenantId, vehicleId);
        current(prev.version, c.version);
        const busy = await tx.query<unknown[]>(
          `SELECT 1 FROM logistics_trips WHERE tenant_id=$1 AND vehicle_id=$2
        AND state IN ('PLANNED','LOADING','IN_TRANSIT') LIMIT 1`,
          [actor.tenantId, vehicleId],
        );
        ensure(!busy.length);
        await tx.query(
          'UPDATE logistics_vehicles SET plate=$3,vehicle=$4 WHERE tenant_id=$1 AND id=$2',
          [actor.tenantId, vehicleId, c.plate, v],
        );
      } else {
        await tx.query(
          'INSERT INTO logistics_vehicles(tenant_id,id,plate,vehicle) VALUES($1,$2,$3,$4)',
          [actor.tenantId, vehicleId, c.plate, v],
        );
      }
      return v;
    });
  }

  public planTrip(actor: WorkspacePrincipal, raw: TripPlan) {
    dispatcher(actor);
    const c = plan(raw);
    return this.write<Trip>(actor, c.tripId ? 'REPLAN' : 'CREATE', c, async (tx) => {
      const previous = c.tripId ? await this.readAssigned(tx, actor, c.tripId) : undefined;
      if (previous) {
        current(previous.version, c.version);
        ensure(previous.state === 'DRAFT' || previous.state === 'PLANNED');
      }
      const v = await this.getVehicle(tx, actor.tenantId, c.vehicleId);
      ensure(v.active);
      const [driver, orders] = await Promise.all([
        this.sources.driver(actor, c.driverId),
        this.sources.orders(
          actor,
          c.stops.flatMap((s) => s.cargo.map((l) => ({ orderId: l.orderId, linkId: s.linkId }))),
        ),
      ]);
      const trip = buildTrip(c, v, driver, orders, previous);
      await this.saveTrip(tx, actor.tenantId, trip);
      return trip;
    });
  }

  public changeTrip(actor: WorkspacePrincipal, raw: TripAction) {
    const c = action(raw);
    const admin = ['PLAN', 'CANCEL', 'RECONCILE'].includes(c.action);
    if (admin) dispatcher(actor);
    return this.write<Trip>(actor, c.action, c, async (tx) => {
      const trip = await this.readAssigned(tx, actor, c.tripId);
      if (!admin && trip.driverId !== actor.sub) denied();
      current(trip.version, c.version);
      if (['PLAN', 'LOAD', 'DEPART'].includes(c.action)) {
        const v = await this.getVehicle(tx, actor.tenantId, trip.vehicle.vehicleId);
        ensure(v.active && v.version === trip.vehicle.version);
        const [driver, orders] = await Promise.all([
          this.sources.driver(actor, trip.driverId),
          this.sources.orders(
            actor,
            trip.stops.flatMap((s) =>
              s.cargo.map((l) => ({ orderId: l.orderId, linkId: s.linkId })),
            ),
          ),
        ]);
        trip.driverName = driver.driverName;
        verifyOrders(trip, orders);
      }
      if (c.action === 'RECONCILE') {
        const stop = trip.stops.find((s) => s.stopId === c.stopId);
        if (!stop) missing();
        ensure(stop.reportedAt && !stop.reconciledAt && stop.cargo.some((l) => l.actual));
        await this.sources.reconcile(actor, stop, c.acceptances, c.reason);
        for (const ref of c.acceptances) {
          await tx.query(
            'INSERT INTO logistics_acceptances(tenant_id,order_id,version,trip_id,stop_id) VALUES($1,$2,$3,$4,$5)',
            [actor.tenantId, ref.orderId, ref.version, trip.tripId, stop.stopId],
          );
        }
      }
      progress(trip, c);
      await this.saveTrip(tx, actor.tenantId, trip);
      return trip;
    });
  }

  private async saveTrip(tx: EntityManager, tenantId: string, t: Trip) {
    const params = [
      tenantId,
      t.tripId,
      t.vehicle.vehicleId,
      t.driverId,
      t.startsAt,
      t.endsAt,
      t.state,
    ];
    if (['PLANNED', 'LOADING', 'IN_TRANSIT'].includes(t.state)) {
      const busy = await tx.query<unknown[]>(
        `SELECT 1 FROM logistics_trips
    WHERE tenant_id=$1 AND id<>$2 AND (vehicle_id=$3 OR driver_id=$4)
    AND state IN ('PLANNED','LOADING','IN_TRANSIT')
    AND ((starts_at<$6 AND ends_at>$5) OR (state IN ('LOADING','IN_TRANSIT') AND $7::text IN ('LOADING','IN_TRANSIT'))) LIMIT 1`,
        params,
      );
      ensure(!busy.length);
    }
    await tx.query(
      `INSERT INTO logistics_trips(tenant_id,id,vehicle_id,driver_id,starts_at,ends_at,state,trip)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(tenant_id,id) DO UPDATE SET
    vehicle_id=excluded.vehicle_id,driver_id=excluded.driver_id,starts_at=excluded.starts_at,
    ends_at=excluded.ends_at,state=excluded.state,trip=excluded.trip`,
      [...params, t],
    );
    await tx.query('DELETE FROM logistics_orders WHERE tenant_id=$1 AND trip_id=$2', [
      tenantId,
      t.tripId,
    ]);
    const lines = t.stops.flatMap((s) =>
      s.cargo.map((c) => ({
        stop: s.stopId,
        link: s.linkId,
        order_id: c.orderId,
        line: c.lineId,
        reserved:
          t.state !== 'DRAFT' && s.status !== 'CANCELLED' && !s.reconciledAt && c.actual !== 0,
      })),
    );
    await tx.query(
      `INSERT INTO logistics_orders(tenant_id,trip_id,stop_id,link_id,order_id,line_id,reserved)
   SELECT $1::uuid,$2::uuid,r.stop,r.link,r.order_id,r.line,r.reserved FROM jsonb_to_recordset($3::jsonb)
   AS r(stop uuid,link uuid,order_id uuid,line uuid,reserved boolean)`,
      [tenantId, t.tripId, JSON.stringify(lines)],
    );
  }
}
