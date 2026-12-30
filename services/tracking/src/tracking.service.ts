import type { NoticeEvent } from '@retcon/contracts';
import { queueNotices } from '@retcon/platform';
import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ActiveTripKey,
  ApproachKey,
  BatchResult,
  MapPosition,
  PositionBatch,
  PositionHistory,
  PositionHistoryQuery,
  PositionInput,
  PositionQuality,
  PositionRecord,
  PositionResult,
  SessionChange,
  SessionInfo,
  TrackingScope,
  TrackingView,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import {
  check,
  classify,
  ensure,
  fail,
  id,
  missing,
  validateBatch,
  validateSession,
} from './positions';
import { TripAccess } from './trip-access';

type StoredSession = SessionInfo & { shareId?: string };
interface SessionRow {
  info: StoredSession;
  deviceId: string;
  driverId: string;
  lastUpload: Date | null;
}
interface StoredPoint {
  sequence: number;
  point: MapPosition;
  quality: PositionQuality;
}
function iso(ms: number) {
  return new Date(ms).toISOString();
}
function duplicate(): never {
  fail(status.ALREADY_EXISTS, 'Conflicting tracking request');
}
function requireDevice(
  row: SessionRow | undefined,
  key: { sessionId?: string; deviceId: string },
  scope: TrackingScope,
): asserts row is SessionRow {
  ensure(
    row &&
      row.info.sessionId === key.sessionId &&
      row.deviceId === key.deviceId &&
      row.driverId === scope.driverId,
  );
}

@Injectable()
export class TrackingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrackingService.name);
  private timer?: NodeJS.Timeout;
  private readonly retentionDays: number;
  private readonly staleMs: number;
  private readonly shareMs: number;
  public constructor(
    private readonly db: DataSource,
    private readonly access: TripAccess,
    config: ConfigService,
  ) {
    this.retentionDays = config.getOrThrow<number>('retentionDays');
    this.staleMs = config.getOrThrow<number>('staleSeconds') * 1000;
    this.shareMs = config.getOrThrow<number>('shareMinutes') * 60000;
  }

  public onModuleInit() {
    const prune = () => {
      void this.prune().catch(() => this.logger.warn('Tracking retention cleanup failed'));
    };
    prune();
    this.timer = setInterval(prune, 3600000);
    this.timer.unref();
  }
  public onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async prune() {
    await this.db.query(
      'DELETE FROM tracking_positions WHERE received_at<now()-make_interval(days => $1::integer)',
      [this.retentionDays],
    );
    await this.db.query(
      'DELETE FROM tracking_sessions WHERE expires_at<now()-make_interval(days => $1::integer)',
      [this.retentionDays],
    );
  }

  public async check() {
    await this.db.query(
      'SELECT 1 FROM tracking_sessions,tracking_positions,tracking_controls LIMIT 0',
    );
    return { ready: true };
  }

  private async active(tx: EntityManager, scope: TrackingScope) {
    const [row] = await tx.query<SessionRow[]>(
      `
    SELECT info,driver_id AS "driverId",device_id AS "deviceId",last_upload AS "lastUpload"
    FROM tracking_sessions WHERE tenant_id=$1 AND trip_id=$2 AND NOT closed AND expires_at>clock_timestamp()`,
      [scope.supplierId, scope.tripId],
    );
    return row;
  }

  private async write<T>(
    actor: WorkspacePrincipal,
    tripId: string,
    run: (
      tx: EntityManager,
      scope: TrackingScope,
      row: SessionRow | undefined,
      now: number,
    ) => Promise<T>,
  ): Promise<T> {
    if (actor.role === 'AUDITOR') fail(status.PERMISSION_DENIED, 'Driver required');
    return this.db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        actor.tenantId + ':' + tripId,
      ]);
      const scope = await this.access.resolve(actor, { tripId });
      if (scope.supplierId !== actor.tenantId || scope.driverId !== actor.sub)
        fail(status.PERMISSION_DENIED, 'Assigned driver required');
      return run(tx, scope, await this.active(tx, scope), Date.now());
    });
  }

  public async changeSession(actor: WorkspacePrincipal, raw: SessionChange): Promise<SessionInfo> {
    const c = validateSession(raw);
    return this.write(actor, c.tripId, async (tx, scope, row, now) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [
        actor.tenantId + ':' + c.operationId,
      ]);
      const [prior] = await tx.query<{ matches: boolean; result: SessionInfo }[]>(
        `
    SELECT request=$3::jsonb AND driver_id=$4 AS matches,result FROM tracking_controls
    WHERE tenant_id=$1 AND operation_id=$2`,
        [actor.tenantId, c.operationId, c, actor.sub],
      );
      if (prior) {
        if (!prior.matches) duplicate();
        return prior.result;
      }
      let info: StoredSession;
      if (c.action === 'START') {
        ensure(!row);
        await tx.query(
          'UPDATE tracking_sessions SET closed=true WHERE tenant_id=$1 AND trip_id=$2 AND NOT closed',
          [actor.tenantId, c.tripId],
        );
        info = {
          sessionId: randomUUID(),
          version: 1,
          startedAt: iso(now),
          expiresAt: iso(now + 86400000),
        };
        await tx.query(
          `INSERT INTO tracking_sessions(id,tenant_id,trip_id,driver_id,device_id,started_at,expires_at,info)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            info.sessionId,
            actor.tenantId,
            c.tripId,
            actor.sub,
            c.deviceId,
            info.startedAt,
            info.expiresAt,
            info,
          ],
        );
      } else {
        requireDevice(row, c, scope);
        if (c.version !== row.info.version) fail(status.ABORTED, 'Tracking version changed');
        const { sessionId, version, startedAt, expiresAt } = row.info;
        info = { sessionId, version: version + 1, startedAt, expiresAt };
        if (c.action === 'SHARE') {
          ensure(c.stopId === scope.stopId && !scope.arrived);
          info.stopId = scope.stopId;
          info.sharedFrom = iso(now);
          info.shareId = c.operationId;
          info.sharedUntil = iso(Math.min(now + this.shareMs, Date.parse(expiresAt)));
          ensure(scope.linkId && scope.sellerId && scope.siteId);
          const notices: NoticeEvent[] = [];
          for (const order of scope.orders ?? []) {
            notices.push({
              kind: 'APPROACH',
              sourceId: c.operationId,
              at: info.sharedFrom,
              expiresAt: info.sharedUntil,
              linkId: scope.linkId,
              siteId: scope.siteId,
              recipientId: scope.sellerId,
              ...order,
            });
          }
          await queueNotices(tx, actor, ...notices);
          if (c.estimatedArrivalAt) {
            check(Date.parse(c.estimatedArrivalAt) > now && c.estimatedArrivalAt <= expiresAt);
            info.estimatedArrivalAt = c.estimatedArrivalAt;
          }
        } else if (c.action === 'STOP') info.stoppedAt = iso(now);
        await tx.query('UPDATE tracking_sessions SET info=$2,closed=$3 WHERE id=$1', [
          sessionId,
          info,
          c.action === 'STOP',
        ]);
      }
      await tx.query(
        `INSERT INTO tracking_controls(tenant_id,operation_id,driver_id,session_id,request,result)
     VALUES($1,$2,$3,$4,$5,$6)`,
        [actor.tenantId, c.operationId, actor.sub, info.sessionId, c, info],
      );
      return info;
    });
  }

  private async latest(tx: EntityManager, sessionId: string) {
    const [row] = await tx.query<StoredPoint[]>(
      `
    SELECT sequence,quality,point FROM tracking_positions
     WHERE session_id=$1 AND quality='VALID' ORDER BY observed_at DESC LIMIT 1`,
      [sessionId],
    );
    return row;
  }

  public async ingestPositions(
    actor: WorkspacePrincipal,
    raw: PositionBatch,
  ): Promise<BatchResult> {
    const c = validateBatch(raw);
    return this.write(actor, c.tripId, async (tx, scope, row, now) => {
      requireDevice(row, c, scope);
      const existing = await tx.query<StoredPoint[]>(
        `SELECT sequence,quality,point FROM tracking_positions
      WHERE session_id=$1 AND sequence=ANY($2::int[])`,
        [c.sessionId, c.points.map((p) => p.sequence)],
      );
      const previous = new Map(existing.map((p) => [p.sequence, p]));
      const latest = await this.latest(tx, c.sessionId);
      let last: PositionInput | undefined = latest
        ? { ...latest.point, sequence: latest.sequence }
        : undefined;
      const results = new Map<number, PositionResult>();
      const fresh: StoredPoint[] = [];
      for (const input of [...c.points].sort((a, b) => a.sequence - b.sequence)) {
        const { sequence, ...value } = input;
        const prior = previous.get(sequence);
        if (prior) {
          const p = prior.point;
          if (
            p.latitude !== value.latitude ||
            p.longitude !== value.longitude ||
            p.accuracyMeters !== value.accuracyMeters ||
            p.observedAt !== value.observedAt
          )
            duplicate();
          results.set(sequence, { sequence, quality: prior.quality, replay: true });
          continue;
        }
        const at = Date.parse(value.observedAt);
        check(
          at >= Date.parse(row.info.startedAt) && at >= Date.parse(scope.departedAt) && at <= now,
        );
        const quality = classify(input, last);
        fresh.push({ sequence, quality, point: { ...value, receivedAt: iso(now) } });
        results.set(sequence, { sequence, quality, replay: false });
        if (quality === 'VALID') last = input;
      }
      if (fresh.length) {
        if (row.lastUpload && now - row.lastUpload.getTime() < 2000)
          fail(status.RESOURCE_EXHAUSTED, 'Upload rate exceeded');
        await tx.query(
          `INSERT INTO tracking_positions(session_id,sequence,quality,observed_at,received_at,point,stop_id)
       SELECT $1::uuid,r.sequence,r.quality,(r.point->>'observedAt')::timestamptz,$2::timestamptz,r.point,$4::uuid
       FROM jsonb_to_recordset($3::jsonb) AS r(sequence int,quality text,point jsonb)`,
          [c.sessionId, iso(now), JSON.stringify(fresh), scope.stopId ?? null],
        );
        await tx.query('UPDATE tracking_sessions SET last_upload=$2 WHERE id=$1', [
          c.sessionId,
          iso(now),
        ]);
      }
      return { items: c.points.map((p) => results.get(p.sequence)!) };
    });
  }

  public async getLatest(actor: WorkspacePrincipal, key: ActiveTripKey) {
    const scope = await this.access.resolve(actor, { tripId: id(key.tripId) });
    if (scope.supplierId !== actor.tenantId) missing();
    return this.view(scope, false);
  }

  public async getApproach(actor: WorkspacePrincipal, key: ApproachKey, shareId?: string) {
    const scope = await this.access.resolve(actor, {
      linkId: id(key.linkId),
      orderId: id(key.orderId),
      lineId: key.lineId === undefined ? undefined : id(key.lineId),
    });
    if (scope.supplierId === actor.tenantId || !scope.stopId) missing();
    return this.view(scope, true, shareId);
  }

  private async view(
    scope: TrackingScope,
    seller: boolean,
    shareId?: string,
  ): Promise<TrackingView> {
    // Read the sharing window and its position in one snapshot. A new leg cannot reuse the preceding marker.
    const [row] = await this.db.query<
      { info: StoredSession; point: MapPosition | null; stopId: string | null }[]
    >(
      `
     SELECT s.info,p.point,p.stop_id AS "stopId" FROM tracking_sessions s
     LEFT JOIN LATERAL (
       SELECT point,stop_id FROM tracking_positions p WHERE p.session_id=s.id AND p.quality='VALID'
       ORDER BY observed_at DESC LIMIT 1
     ) p ON true
     WHERE s.tenant_id=$1 AND s.trip_id=$2 AND s.driver_id=$3 AND NOT s.closed AND s.expires_at>clock_timestamp()`,
      [scope.supplierId, scope.tripId, scope.driverId],
    );
    if (!row) missing();
    const { info, point: position } = row;
    const now = Date.now();
    const shared =
      info.stopId === scope.stopId && info.sharedUntil && Date.parse(info.sharedUntil) > now;
    const view: TrackingView = {
      status: 'WAITING',
      asOf: iso(now),
      plate: scope.plate,
      scheduledAt: scope.scheduledAt,
      expiresAt: seller ? info.sharedUntil : info.expiresAt,
    };
    if (seller) {
      if (!shared || !info.sharedFrom || (shareId !== undefined && info.shareId !== shareId))
        missing();
      if (
        !position ||
        row.stopId !== scope.stopId ||
        position.observedAt <= info.sharedFrom ||
        position.receivedAt <= info.sharedFrom
      )
        return view;
    }
    if (!position) return view;
    const stale = now - Date.parse(position.observedAt) >= this.staleMs;
    view.status = stale ? 'STALE' : scope.arrived ? 'ARRIVED' : 'LIVE';
    // Three decimal places can displace the marker by up to 79 m at the equator.
    view.position = seller
      ? {
          ...position,
          latitude: Number(position.latitude.toFixed(3)),
          longitude: Number(position.longitude.toFixed(3)),
          accuracyMeters: Math.ceil(position.accuracyMeters + 80),
        }
      : position;
    if (
      view.status === 'LIVE' &&
      shared &&
      info.estimatedArrivalAt &&
      Date.parse(info.estimatedArrivalAt) > now
    )
      view.estimatedArrivalAt = info.estimatedArrivalAt;
    return view;
  }

  public async listPositions(
    actor: WorkspacePrincipal,
    q: PositionHistoryQuery,
  ): Promise<PositionHistory> {
    check(
      Number.isInteger(q.page) &&
        q.page >= 1 &&
        q.page <= 1000000 &&
        Number.isInteger(q.limit) &&
        q.limit >= 1 &&
        q.limit <= 100,
    );
    const scope = await this.access.resolve(actor, { tripId: id(q.tripId) });
    if (scope.supplierId !== actor.tenantId) missing();
    const [row] = await this.db.query<{ items: PositionRecord[]; total: number }[]>(
      `
    WITH history AS (SELECT p.* FROM tracking_positions p JOIN tracking_sessions s ON s.id=p.session_id
     WHERE s.tenant_id=$1 AND s.trip_id=$2 AND s.driver_id=$3 AND p.received_at>now()-make_interval(days => $4::integer))
    SELECT (SELECT count(*)::int FROM history) AS total,COALESCE(jsonb_agg(jsonb_build_object(
      'sessionId',session_id,'sequence',sequence,'quality',quality,'point',point)
      ORDER BY observed_at DESC,session_id,sequence DESC),'[]'::jsonb) AS items
    FROM (SELECT * FROM history ORDER BY observed_at DESC,session_id,sequence DESC LIMIT $5 OFFSET $6) t`,
      [
        actor.tenantId,
        q.tripId,
        scope.driverId,
        this.retentionDays,
        q.limit,
        (q.page - 1) * q.limit,
      ],
    );
    return { ...row!, limit: q.limit, page: q.page };
  }
}
