import { noticeKey } from '@retcon/platform';
import { randomUUID } from 'node:crypto';
import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { isUUID, isISO8601 } from 'class-validator';
import { noticeKinds } from '@retcon/contracts';
import type {
  NoticeEvent,
  Notice,
  NoticeSettings,
  NoticeKey,
  InboxQuery,
  InboxPage,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource } from 'typeorm';
import { NotificationsSources } from './sources';

function check(test: unknown): asserts test {
  if (!test)
    throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Invalid notice input' });
}
function missing(): never {
  throw new RpcException({ code: status.NOT_FOUND, message: 'Notice unavailable' });
}
function validTime(value: string) {
  return (
    isISO8601(value, { strict: true }) && Number.isFinite(Date.parse(value)) && value.endsWith('Z')
  );
}
interface Row {
  id: string;
  event: NoticeEvent;
  readAt: Date | null;
}

@Injectable()
export class NotificationsService {
  public constructor(
    private readonly db: DataSource,
    private readonly sources: NotificationsSources,
  ) {}
  public async check() {
    await this.db.query('SELECT 1 FROM notices,notice_reads,notice_settings LIMIT 0');
    return { ready: true };
  }
  public async publish(actor: WorkspacePrincipal, event: NoticeEvent) {
    const { kind, linkId, siteId, orderId, recipientId, sourceId, revision, at, expiresAt } = event;
    check(noticeKinds.includes(kind) && actor.role !== 'AUDITOR');
    check(
      [linkId, siteId, orderId, recipientId, sourceId].every((id) => isUUID(id)) && validTime(at),
    );
    if (kind === 'APPROACH') {
      check(
        actor.tenantId !== recipientId &&
          event.lineId &&
          isUUID(event.lineId) &&
          expiresAt &&
          validTime(expiresAt) &&
          Date.parse(expiresAt) > Date.parse(at),
      );
    } else {
      check(!expiresAt && event.fulfillmentVersion && event.fulfillmentVersion > 0);
      if (kind !== 'OVERDUE') check(actor.tenantId !== recipientId && revision && revision > 0);
    }
    const dedup = noticeKey(event);
    const [saved] = await this.db.query<{ id: string }[]>(
      `INSERT INTO notices AS n(id,tenant_id,link_id,site_id,kind,available_at,expires_at,event,dedup)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
 ON CONFLICT(dedup) DO UPDATE SET dedup=excluded.dedup WHERE n.event=excluded.event RETURNING id`,
      [randomUUID(), recipientId, linkId, siteId, kind, at, expiresAt ?? null, event, dedup],
    );
    if (!saved)
      throw new RpcException({ code: status.ALREADY_EXISTS, message: 'Conflicting notice' });
    return { ok: true };
  }
  private async sites(actor: WorkspacePrincipal, linkId: string) {
    check(isUUID(linkId));
    const { link, sites } = await this.sources.getPartnerLink(actor, { id: linkId });
    if (link.state !== 'ACTIVE' || ![link.sellerId, link.supplierId].includes(actor.tenantId))
      missing();
    return sites.map((s) => s.id);
  }
  private async visible(actor: WorkspacePrincipal, rows: Row[]): Promise<Notice[]> {
    // A due date is only a reminder candidate. Inventory decides whether a return is outstanding.
    const groups = new Map<string, string[]>();
    for (const { event } of rows) {
      if (event.kind !== 'OVERDUE') continue;
      const ids = groups.get(event.siteId) ?? [];
      ids.push(event.sourceId);
      groups.set(event.siteId, ids);
    }
    const outstanding = new Set<string>();
    const live = new Set<string>();
    const jobs: Array<() => Promise<void>> = [];
    for (const [siteId, operationIds] of groups) {
      jobs.push(async () => {
        const { items } = await this.sources.getReceiptStatuses(actor, {
          linkId: rows[0]!.event.linkId,
          siteId,
          operationIds,
        });
        for (const item of items) if (item.state === 'OUTSTANDING') outstanding.add(item.receiptId);
      });
    }
    for (const { event, id } of rows) {
      if (event.kind !== 'APPROACH') continue;
      jobs.push(async () => {
        try {
          const { active, expiresAt } = await this.sources.checkApproach(actor, event);
          if (
            active &&
            expiresAt === event.expiresAt &&
            expiresAt &&
            Date.parse(expiresAt) > Date.now()
          )
            live.add(id);
        } catch (error) {
          const failure = error instanceof RpcException ? error.getError() : undefined;
          if (
            failure &&
            typeof failure === 'object' &&
            'code' in failure &&
            failure.code === status.NOT_FOUND
          )
            return;
          throw error;
        }
      });
    }
    for (let i = 0; i < jobs.length; i += 5)
      await Promise.all(jobs.slice(i, i + 5).map((run) => run()));
    return rows
      .filter(({ event, id }) =>
        event.kind === 'OVERDUE'
          ? outstanding.has(event.sourceId)
          : event.kind !== 'APPROACH' || live.has(id),
      )
      .map(({ event, id, readAt }) => ({ ...event, id, readAt: readAt?.toISOString() }));
  }
  public async listNotices(actor: WorkspacePrincipal, q: InboxQuery): Promise<InboxPage> {
    check(
      Number.isInteger(q.limit) &&
        q.limit >= 1 &&
        q.limit <= 50 &&
        (q.before === undefined || isUUID(q.before)),
    );
    const sites = await this.sites(actor, q.linkId);
    const rows = await this.db.query<Row[]>(
      `
 SELECT n.id,n.event,r.read_at AS "readAt" FROM notices n
 LEFT JOIN notice_reads r ON r.notice_id=n.id AND r.user_id=$3
 LEFT JOIN notice_settings s ON s.tenant_id=n.tenant_id AND s.user_id=$3
 WHERE n.tenant_id=$1 AND n.link_id=$2 AND n.site_id=ANY($4::uuid[]) AND n.available_at<=now()
 AND (n.expires_at IS NULL OR n.expires_at>now()) AND (NOT $5::boolean OR r.notice_id IS NULL)
 AND (s.muted IS NULL OR n.kind<>ALL(s.muted))
 AND ($6::uuid IS NULL OR (n.available_at,n.id)<(SELECT available_at,id FROM notices WHERE tenant_id=$1 AND link_id=$2 AND id=$6))
 ORDER BY n.available_at DESC,n.id DESC LIMIT $7`,
      [
        actor.tenantId,
        q.linkId,
        actor.sub,
        sites,
        q.unread ?? false,
        q.before ?? null,
        q.limit + 1,
      ],
    );
    const batch = rows.slice(0, q.limit);
    return {
      items: await this.visible(actor, batch),
      next: rows.length > q.limit ? batch.at(-1)!.id : undefined,
    };
  }
  public async markRead(actor: WorkspacePrincipal, q: NoticeKey) {
    check(isUUID(q.id));
    const sites = await this.sites(actor, q.linkId);
    const rows = await this.db.query<Row[]>(
      `SELECT id,event,NULL AS "readAt" FROM notices WHERE tenant_id=$1 AND link_id=$2 AND id=$3 AND site_id=ANY($4::uuid[]) AND available_at<=now() AND (expires_at IS NULL OR expires_at>now())`,
      [actor.tenantId, q.linkId, q.id, sites],
    );
    if (!(await this.visible(actor, rows)).length) missing();
    await this.db.query(
      'INSERT INTO notice_reads(notice_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [q.id, actor.sub],
    );
    return { ok: true };
  }
  public async getSettings(actor: WorkspacePrincipal): Promise<NoticeSettings> {
    const [settings] = await this.db.query<NoticeSettings[]>(
      'SELECT muted FROM notice_settings WHERE tenant_id=$1 AND user_id=$2',
      [actor.tenantId, actor.sub],
    );
    return settings ?? { muted: [] };
  }
  public async setSettings(actor: WorkspacePrincipal, input: NoticeSettings) {
    const muted = input.muted ?? [];
    check(
      Array.isArray(muted) &&
        muted.every((kind) => noticeKinds.includes(kind)) &&
        new Set(muted).size === muted.length,
    );
    await this.db.query(
      `INSERT INTO notice_settings(tenant_id,user_id,muted) VALUES($1,$2,$3::text[]) ON CONFLICT(tenant_id,user_id) DO UPDATE SET muted=excluded.muted`,
      [actor.tenantId, actor.sub, muted],
    );
    return { muted };
  }
}
