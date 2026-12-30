import { Injectable } from '@nestjs/common';
import type {
  AccountPeriod,
  ReportPeriod,
  HandoverKey,
  ComparisonQuery,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { ReportingSources } from './sources';
import { period, id, version } from './rules';
import { containers } from './containers';
import { statement } from './statement';
import { audit } from './audit';
import { workload, compare } from './comparison';

@Injectable()
export class ReportingService {
  public constructor(private readonly sources: ReportingSources) {}
  public check() {
    return { ready: true };
  }
  public async containers(actor: WorkspacePrincipal, input: ReportPeriod) {
    const q = period(input);
    return containers(q, await this.sources.getStockFacts(actor, q));
  }
  public async statement(actor: WorkspacePrincipal, input: AccountPeriod) {
    const q = { ...period(input), contractVersion: version(input.contractVersion) };
    return statement(q, await this.sources.getReportJournal(actor, q));
  }
  public async handoverAudit(actor: WorkspacePrincipal, input: HandoverKey) {
    const doc = await this.sources.getDocument(actor, {
      linkId: id(input.linkId),
      orderId: id(input.orderId),
      fulfillmentVersion: version(input.fulfillmentVersion),
    });
    const { linkId, siteId, contractVersion } = doc.basis;
    const [stock, journal] = await Promise.all([
      this.sources.getStockFacts(actor, { linkId, siteId }),
      this.sources.getReportJournal(actor, { linkId, siteId, contractVersion }),
    ]);
    return audit(doc, stock, journal);
  }
  public async compareSync(actor: WorkspacePrincipal, input: ComparisonQuery) {
    const samples = workload(input.samples);
    return compare(
      samples,
      await this.sources.getTransferFacts(actor, {
        operationIds: samples.map((s) => s.operationId),
      }),
    );
  }
}
