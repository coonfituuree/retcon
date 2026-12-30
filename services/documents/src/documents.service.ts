import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { status } from '@grpc/grpc-js';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { queueNotices } from '@retcon/platform';
import type {
  DocumentCommand,
  DocumentPageQuery,
  DocumentPage,
  DocumentRevision,
  HandoverDocument,
  HandoverKey,
  EvidenceFile,
  EvidenceKey,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DocumentsSources } from './sources';
import { command, denied, digest, fail, key, missing, orderKey, positive } from './rules';

@Injectable()
export class DocumentsService {
  public constructor(
    private readonly db: DataSource,
    private readonly sources: DocumentsSources,
  ) {}
  public async check() {
    await this.db.query('SELECT 1 FROM handovers,document_revisions,notice_outbox LIMIT 0');
    return { ready: true };
  }
  private async load(tx: EntityManager, q: HandoverKey, through?: number) {
    const [doc] = await tx.query<HandoverDocument[]>(
      `
 SELECT d.id AS "documentId",d.basis,max(r.version) AS version,
 (array_agg(r.state ORDER BY r.version DESC))[1] AS state,
 jsonb_agg(r.revision ORDER BY r.version) AS revisions
 FROM handovers d JOIN document_revisions r ON d.id=r.document_id
 WHERE d.link_id=$1 AND d.order_id=$2 AND d.fulfillment_version=$3 AND ($4::int IS NULL OR r.version<=$4)
 GROUP BY d.id`,
      [q.linkId, q.orderId, q.fulfillmentVersion, through ?? null],
    );
    return doc;
  }

  public async changeDocument(
    actor: WorkspacePrincipal,
    input: DocumentCommand,
  ): Promise<HandoverDocument> {
    if (actor.role === 'AUDITOR') denied();
    const { file, request: q } = command(input);
    const { linkId, orderId, fulfillmentVersion, operationId, action } = q;
    return this.db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        actor.tenantId + ':' + operationId,
      ]);
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [
        [linkId, orderId, fulfillmentVersion].join(':'),
      ]);
      const basis = await this.sources.getHandover(actor, q);
      const supplier = actor.tenantId === basis.supplierId;
      if (!supplier && actor.tenantId !== basis.sellerId) missing();
      const [prior] = await tx.query<{ matches: boolean; version: number }[]>(
        `SELECT request=$3::jsonb AND actor_id=$4 AS matches,version
 FROM document_revisions WHERE tenant_id=$1 AND operation_id=$2`,
        [actor.tenantId, operationId, q, actor.sub],
      );
      if (prior && !prior.matches) fail(status.ALREADY_EXISTS, 'Operation reused');
      const current = await this.load(tx, q, prior?.version);
      if (prior) {
        if (!current) missing();
        return current;
      }
      if ((current?.version ?? 0) !== q.version) fail(status.ABORTED, 'Document changed');
      if (action === 'ISSUE') {
        if (current) fail(status.ALREADY_EXISTS, 'Handover already issued');
      } else {
        if (!current) missing();
        const issuer = current.revisions[0]!.organizationId;
        if (action === 'CORRECT') {
          if (actor.tenantId !== issuer) denied();
        } else {
          if (actor.tenantId === issuer) denied();
          if (current.state !== 'PENDING') fail(status.FAILED_PRECONDITION, 'No pending review');
        }
      }
      const documentId = current?.documentId ?? randomUUID();
      if (!current)
        await tx.query(
          'INSERT INTO handovers(id,link_id,order_id,fulfillment_version,basis) VALUES($1,$2,$3,$4,$5)',
          [documentId, linkId, orderId, fulfillmentVersion, basis],
        );
      const state =
        action === 'ACCEPT' ? 'ACCEPTED' : action === 'DISPUTE' ? 'DISPUTED' : 'PENDING';
      const version = q.version + 1;
      const revision: DocumentRevision = {
        version,
        action,
        authorId: actor.sub,
        organizationId: actor.tenantId,
        at: new Date().toISOString(),
        note: q.note,
        evidence: q.evidence,
        declaredQuantity:
          q.declaredQuantity ?? current?.revisions.at(-1)?.declaredQuantity ?? basis.quantity,
      };
      await tx.query(
        `INSERT INTO document_revisions(document_id,version,tenant_id,operation_id,actor_id,request,revision,state,evidence)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          documentId,
          version,
          actor.tenantId,
          operationId,
          actor.sub,
          q,
          revision,
          state,
          file?.data ?? null,
        ],
      );
      await queueNotices(tx, actor, {
        kind: state === 'ACCEPTED' ? 'ACCEPTED' : state === 'DISPUTED' ? 'DISPUTE' : 'APPROVAL',
        linkId,
        orderId,
        siteId: basis.siteId,
        recipientId: supplier ? basis.sellerId : basis.supplierId,
        sourceId: documentId,
        at: revision.at,
        fulfillmentVersion,
        revision: version,
      });
      return {
        documentId,
        basis: current?.basis ?? basis,
        state,
        version,
        revisions: [...(current?.revisions ?? []), revision],
      };
    });
  }
  public async getDocument(actor: WorkspacePrincipal, input: HandoverKey) {
    const q = key(input);
    await this.sources.getOrder(actor, q);
    const doc = await this.load(this.db.manager, q);
    if (!doc) missing();
    return doc;
  }
  public async listDocuments(
    actor: WorkspacePrincipal,
    input: DocumentPageQuery,
  ): Promise<DocumentPage> {
    const q = orderKey(input);
    const page = positive(input.page, 1000000),
      limit = positive(input.limit, 100);
    await this.sources.getOrder(actor, q);
    const [row] = await this.db.query<Pick<DocumentPage, 'items' | 'total'>[]>(
      `
 WITH docs AS (SELECT d.id AS "documentId",d.fulfillment_version AS "fulfillmentVersion",
 r.version,r.state,r.revision->>'at' AS "updatedAt" FROM handovers d
 JOIN LATERAL (SELECT version,state,revision FROM document_revisions WHERE document_id=d.id ORDER BY version DESC LIMIT 1) r ON true
 WHERE link_id=$1 AND order_id=$2)
 SELECT (SELECT count(*)::int FROM docs) AS total,coalesce(jsonb_agg(t ORDER BY "fulfillmentVersion" DESC),'[]'::jsonb) AS items
 FROM (SELECT * FROM docs ORDER BY "fulfillmentVersion" DESC LIMIT $3 OFFSET $4) t`,
      [q.linkId, q.orderId, limit, (page - 1) * limit],
    );
    return { ...row!, page, limit };
  }
  public async getEvidence(actor: WorkspacePrincipal, input: EvidenceKey): Promise<EvidenceFile> {
    const q = key(input);
    const version = positive(input.version);
    await this.sources.getOrder(actor, q);
    const [file] = await this.db.query<EvidenceFile[]>(
      `SELECT r.evidence AS data,r.revision->'evidence' AS info
 FROM handovers d JOIN document_revisions r ON d.id=r.document_id
 WHERE d.link_id=$1 AND d.order_id=$2 AND d.fulfillment_version=$3 AND r.version=$4 AND r.evidence IS NOT NULL`,
      [q.linkId, q.orderId, q.fulfillmentVersion, version],
    );
    if (!file) missing();
    if (digest(file.data) !== file.info.sha256)
      fail(status.DATA_LOSS, 'Evidence checksum mismatch');
    return file;
  }
}
