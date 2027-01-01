import { status } from '@grpc/grpc-js';
import { Injectable } from '@nestjs/common';
import type {
  ReportJournal,
  ReceiptStatus,
  SettlementScope,
  SettlementCommand,
  SettlementQuery,
  SettlementEntry,
  Statement,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { DataSource, QueryFailedError } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { delivery, Ledger } from './ledger';
import { checkPosting, command, fail, missing, query, scope } from './rules';
import { SettlementsSources } from './settlements-sources';

function duplicate(): never {
  fail(status.ALREADY_EXISTS, 'Duplicate operation or payment reference');
}

@Injectable()
export class SettlementsService {
  public constructor(
    private readonly db: DataSource,
    private readonly sources: SettlementsSources,
  ) {}

  public async check() {
    await this.db.query('SELECT 1 FROM settlement_entries, settlement_inspections LIMIT 0');
    return { ready: true };
  }

  public async reportJournal(
    actor: WorkspacePrincipal,
    raw: SettlementScope,
  ): Promise<ReportJournal> {
    return this.withAccount(actor, scope(raw), async (tx, key, access) => {
      // Synchronize commerce first and read entries and control totals under the account lock.
      const ledger = await this.load(tx, actor, key);
      const page = ledger.statement(
        { ...key, view: 'ENTRIES', page: 1, limit: 2000 },
        access.linkState,
      );
      if (
        page.total > page.entries.length ||
        Buffer.byteLength(JSON.stringify(page.entries)) > 3000000
      )
        fail(status.RESOURCE_EXHAUSTED, 'Reporting journal too large');
      return {
        entries: page.entries.reverse(),
        totals: page.totals,
        asOf: new Date().toISOString(),
      };
    });
  }

  public async statement(actor: WorkspacePrincipal, raw: SettlementQuery): Promise<Statement> {
    const q = query(raw);
    return this.withAccount(actor, scope(q), async (tx, key, access) => {
      const ledger = await this.load(tx, actor, key);
      return ledger.statement(q, access.linkState);
    });
  }

  public async post(actor: WorkspacePrincipal, raw: SettlementCommand): Promise<SettlementEntry> {
    if (actor.role !== 'ADMIN') fail(status.PERMISSION_DENIED, 'Supplier administrator required');
    const c = command(raw);
    return this.withAccount(
      actor,
      scope(c),
      async (tx, key, { supplierId, linkState }) => {
        const [prior] = await tx.query<{ matches: boolean; entry: SettlementEntry }[]>(
          `
      SELECT actor_id=$3 AND request=$4::jsonb AS matches,entry FROM settlement_entries
      WHERE supplier_id=$1 AND operation_id=$2 AND delivery_position IS NULL`,
          [supplierId, c.operationId, actor.sub, c],
        );
        if (prior) {
          if (!prior.matches) duplicate();
          return prior.entry;
        }
        checkPosting(c, linkState);
        const ledger = await this.load(tx, actor, key);
        const entry = ledger.post(c);
        await tx.query(
          `INSERT INTO settlement_entries
      (id,supplier_id,link_id,site_id,contract_version,actor_id,operation_id,reference,request,entry)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            entry.id,
            supplierId,
            key.linkId,
            key.siteId,
            key.contractVersion,
            actor.sub,
            c.operationId,
            c.reference ?? null,
            c,
            entry,
          ],
        );
        return entry;
      },
      true,
    );
  }

  private async load(tx: EntityManager, actor: WorkspacePrincipal, key: SettlementScope) {
    const rows = await tx.query<{ entry: SettlementEntry }[]>(
      `
      SELECT entry FROM settlement_entries WHERE link_id=$1 AND site_id=$2 AND contract_version=$3 ORDER BY sequence`,
      [key.linkId, key.siteId, key.contractVersion],
    );
    const entries = rows.map((r) => r.entry);
    const receiptIds = entries.flatMap((e) => e.receipts.map((r) => r.receiptId));
    // The first inspection for this trip is immutable. Refresh only open receipts.
    const params = [key.linkId, key.siteId, key.contractVersion];
    const inspections = await tx.query<ReceiptStatus[]>(
      `
     SELECT receipt_id AS "receiptId",state,evidence_id AS "evidenceId" FROM settlement_inspections
     WHERE link_id=$1 AND site_id=$2 AND contract_version=$3`,
      params,
    );
    const states = new Map(inspections.map((row) => [row.receiptId, row] as const));
    const open = receiptIds.filter((id) => !states.has(id));
    const updates = await this.sources.statuses(actor, key, open);
    const final: ReceiptStatus[] = [];
    for (const [id, row] of updates) {
      states.set(id, row);
      if (row.state === 'READY' || row.state === 'DAMAGED') final.push(row);
    }
    if (final.length) {
      await tx.query(
        `INSERT INTO settlement_inspections(link_id,site_id,contract_version,receipt_id,state,evidence_id)
       SELECT $1::uuid,$2::uuid,$3::int,r."receiptId",r.state,r."evidenceId"
       FROM jsonb_to_recordset($4::jsonb) AS r("receiptId" uuid,state text,"evidenceId" uuid)`,
        [...params, JSON.stringify(final)],
      );
    }
    return new Ledger(entries, states);
  }

  // One lock covers the cursor, the immutable journal and all balance checks for this account.
  // Commit each backlog page independently. A retry resumes after the last committed delivery.
  private async withAccount<T>(
    actor: WorkspacePrincipal,
    key: SettlementScope,
    run: (
      tx: EntityManager,
      key: SettlementScope,
      access: { supplierId: string; linkState: Statement['linkState'] },
    ) => Promise<T>,
    write = false,
  ): Promise<T> {
    const params = [key.linkId, key.siteId, key.contractVersion];
    const deadline = Date.now() + 8000;
    try {
      do {
        const result = await this.db.transaction(async (tx) => {
          await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
            params.join(':'),
          ]);
          const [cursor] = await tx.query<{ position: string }[]>(
            `
         SELECT COALESCE(max(delivery_position),0)::text AS position FROM settlement_entries
         WHERE link_id=$1 AND site_id=$2 AND contract_version=$3 AND delivery_position IS NOT NULL`,
            params,
          );
          // Commerce verifies membership and the original site scope on every page, including replays.
          const page = await this.sources.billing(actor, { ...key, after: cursor!.position });
          if (
            !['ACTIVE', 'REVOKED'].includes(page.linkState) ||
            ![page.supplierId, page.sellerId].includes(actor.tenantId)
          )
            missing();
          if (page.linkState === 'REVOKED') {
            if (actor.role === 'OPERATOR') missing();
            // Do not open an empty account against a terminated contract.
            if (cursor!.position === '0' && !page.deliveries.length) {
              const [prior] = await tx.query<{ id: string }[]>(
                'SELECT id FROM settlement_entries WHERE link_id=$1 AND site_id=$2 AND contract_version=$3 LIMIT 1',
                params,
              );
              if (!prior) missing();
            }
          }
          if (write && actor.tenantId !== page.supplierId)
            fail(status.PERMISSION_DENIED, 'Supplier required');
          for (const event of page.deliveries) {
            const entry = delivery(event);
            await tx.query(
              `INSERT INTO settlement_entries
         (link_id,site_id,contract_version,supplier_id,id,delivery_position,operation_id,entry)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [...params, page.supplierId, entry.id, event.position, event.operationId, entry],
            );
          }
          if (page.more) return null;
          return { value: await run(tx, key, page) };
        });
        if (result) return result.value;
      } while (Date.now() < deadline);
      fail(status.DEADLINE_EXCEEDED, 'Settlement synchronization incomplete');
    } catch (error) {
      if (error instanceof QueryFailedError && 'code' in error.driverError) {
        if (error.driverError.code === '23505') duplicate();
        if (error.driverError.code === '55P03') fail(status.UNAVAILABLE, 'Settlement account busy');
      }
      throw error;
    }
  }
}
