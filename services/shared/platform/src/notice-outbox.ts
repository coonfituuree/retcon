import { credentials, loadPackageDefinition, Metadata } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  commerceNotificationsContext,
  trackingNotificationsContext,
  documentsNotificationsContext,
  notificationsGrpc,
} from '@retcon/contracts';
import type { NoticeEvent, WorkspacePrincipal, NoticeAck } from '@retcon/contracts';
import { DataSource } from 'typeorm';
import type { MigrationInterface, QueryRunner, EntityManager } from 'typeorm';
import { readGrpcAddress, readRpcKey } from './grpc-config';
import { signRpcActor } from './rpc-context';

export class NoticeOutbox1798675200000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE notice_outbox(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 dedup text NOT NULL UNIQUE, actor jsonb NOT NULL, event jsonb NOT NULL,
 attempts int NOT NULL DEFAULT 0, next_attempt timestamptz DEFAULT now(), delivered_at timestamptz)`);
    await runner.query(
      'CREATE INDEX notice_pending ON notice_outbox(next_attempt,id) WHERE next_attempt IS NOT NULL',
    );
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE notice_outbox');
  }
}

export function noticeKey(event: NoticeEvent) {
  return [
    event.kind,
    event.recipientId,
    event.linkId,
    event.orderId,
    event.sourceId,
    event.revision ?? 0,
  ].join(':');
}

export async function queueNotices(
  tx: EntityManager,
  actor: WorkspacePrincipal,
  ...events: NoticeEvent[]
) {
  if (!events.length) return;
  const { sub, role, tenantId, requestId } = actor;
  const batch = events.map((event) => ({ dedup: noticeKey(event), event }));
  await tx.query(
    `INSERT INTO notice_outbox(dedup,actor,event)
 SELECT dedup,$1::jsonb,event FROM jsonb_to_recordset($2::jsonb) AS jobs(dedup text,event jsonb)
 ON CONFLICT(dedup) DO NOTHING`,
    [{ sub, role, tenantId, requestId }, JSON.stringify(batch)],
  );
}

interface Sender extends Client {
  publishNotice(
    event: NoticeEvent,
    meta: Metadata,
    opts: CallOptions,
    done: (err: Error | null, reply?: NoticeAck) => void,
  ): void;
}
type Constructor = new (address: string, credentials: ChannelCredentials) => Sender;
interface Job {
  id: string;
  attempts: number;
  actor: WorkspacePrincipal;
  event: NoticeEvent;
}
const contexts = {
  commerce: commerceNotificationsContext,
  tracking: trackingNotificationsContext,
  documents: documentsNotificationsContext,
};

@Injectable()
export class NoticeRelay implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NoticeRelay.name);
  private readonly source: keyof typeof contexts;
  private readonly key?: Buffer;
  private client?: Sender;
  private timer?: NodeJS.Timeout;
  private pending?: Promise<void>;
  public constructor(
    private readonly db: DataSource,
    config: ConfigService,
  ) {
    this.source = config.getOrThrow<keyof typeof contexts>('service');
    const name = (
      {
        commerce: 'COMMERCE_NOTIFICATIONS_RPC_SECRET',
        documents: 'DOCUMENTS_NOTIFICATIONS_RPC_SECRET',
        tracking: 'TRACKING_NOTIFICATIONS_RPC_SECRET',
      } as const
    )[this.source];
    if (process.env[name] !== undefined) this.key = readRpcKey(name);
  }
  public onModuleInit() {
    if (!this.key) {
      this.logger.warn('Notice delivery disabled. Pending notices stay in the outbox.');
      return;
    }
    const pkg = loadPackageDefinition(loadSync(notificationsGrpc.protoPath)) as unknown as {
      retcon: { notifications: { v1: { NotificationsService: Constructor } } };
    };
    this.client = new pkg.retcon.notifications.v1.NotificationsService(
      readGrpcAddress('NOTICES_GRPC_TARGET'),
      credentials.createInsecure(),
    );
    const tick = () => {
      if (!this.pending)
        this.pending = this.flush()
          .catch(() => this.logger.warn('Outbox dispatch failed'))
          .finally(() => {
            this.pending = undefined;
          });
    };
    this.timer = setInterval(tick, 3000);
    this.timer.unref();
    tick();
  }
  public async onModuleDestroy() {
    clearInterval(this.timer);
    await this.pending;
    this.client?.close();
  }
  private async flush() {
    // Lease before making a network call. A crashed sender leaves a retryable row.
    const jobs = await this.db.query<Job[]>(`WITH batch AS (
 SELECT id FROM notice_outbox WHERE next_attempt<=now() ORDER BY next_attempt,id LIMIT 20 FOR UPDATE SKIP LOCKED
 ), leased AS (
 UPDATE notice_outbox n SET next_attempt=now()+interval '30 seconds' FROM batch WHERE n.id=batch.id
 RETURNING n.id,n.actor,n.event,n.attempts)
 SELECT * FROM leased`);
    await Promise.all(jobs.map((job) => this.send(job)));
  }
  private async send(job: Job) {
    const context = contexts[this.source];
    const meta = new Metadata();
    meta.set(context.metadataKey, signRpcActor(job.actor, this.key!, context));
    const ok = await new Promise<boolean>((resolve) =>
      this.client!.publishNotice(
        job.event,
        meta,
        { deadline: Date.now() + 3000 },
        (err, response) => resolve(!err && response?.ok === true),
      ),
    );
    const attempts = job.attempts + 1;
    const delay = ok || attempts >= 12 ? null : Math.min(3600, 2 ** attempts) + Math.random() * 3;
    await this.db.query(
      `UPDATE notice_outbox SET attempts=$2, delivered_at=CASE WHEN $3 THEN now() END,
 next_attempt=now()+$4::double precision*interval '1 second' WHERE id=$1 AND delivered_at IS NULL`,
      [job.id, attempts, ok, delay],
    );
    if (!ok && delay === null)
      this.logger.error('Notice delivery exhausted for outbox row ' + job.id);
  }
}
