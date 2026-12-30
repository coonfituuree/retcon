import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { RpcException } from '@nestjs/microservices';
import type {
  WorkspacePrincipal,
  StockFacts,
  SiteKey,
  OperationIds,
  TransferFacts,
  ReportJournal,
  SettlementScope,
  HandoverKey,
  HandoverDocument,
} from '@retcon/contracts';
import {
  inventoryGrpc,
  reportingInventoryContext,
  settlementsGrpc,
  reportingSettlementsContext,
  documentsGrpc,
  reportingDocumentsContext,
} from '@retcon/contracts';
type Rpc<I, O> = (q: I, meta: Metadata, opts: CallOptions) => Observable<O>;
const contexts = {
  inventory: reportingInventoryContext,
  settlements: reportingSettlementsContext,
  documents: reportingDocumentsContext,
};
@Injectable()
export class ReportingSources implements OnModuleInit {
  private inventory!: {
    getStockFacts: Rpc<SiteKey, StockFacts>;
    getTransferFacts: Rpc<OperationIds, TransferFacts>;
  };
  private settlements!: { getReportJournal: Rpc<SettlementScope, ReportJournal> };
  private documents!: { getDocument: Rpc<HandoverKey, HandoverDocument> };
  public constructor(
    private readonly config: ConfigService,
    @Inject('inventory') private readonly inventoryClient: ClientGrpc,
    @Inject('settlements') private readonly settlementsClient: ClientGrpc,
    @Inject('documents') private readonly documentsClient: ClientGrpc,
  ) {}
  public onModuleInit() {
    this.inventory = this.inventoryClient.getService(inventoryGrpc.service);
    this.settlements = this.settlementsClient.getService(settlementsGrpc.service);
    this.documents = this.documentsClient.getService(documentsGrpc.service);
  }
  private async read<I, O>(
    actor: WorkspacePrincipal,
    service: keyof typeof contexts,
    method: Rpc<I, O>,
    input: I,
  ): Promise<O> {
    const meta = new Metadata();
    const context = contexts[service];
    meta.set(
      context.metadataKey,
      signRpcActor(actor, this.config.getOrThrow<Buffer>(service + '.key'), context),
    );
    try {
      return await firstValueFrom(method(input, meta, { deadline: Date.now() + 9500 }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED)
        throw new RpcException({ code: status.NOT_FOUND, message: 'Record unavailable' });
      if (code === status.RESOURCE_EXHAUSTED)
        throw new RpcException({ code, message: 'Source export exceeds limit' });
      if (code === status.INVALID_ARGUMENT)
        throw new RpcException({ code, message: 'Invalid reference' });
      throw new RpcException({ code: status.UNAVAILABLE, message: 'Dependency unavailable' });
    }
  }
  public getStockFacts(actor: WorkspacePrincipal, input: SiteKey) {
    return this.read(actor, 'inventory', this.inventory.getStockFacts, input);
  }
  public getTransferFacts(actor: WorkspacePrincipal, input: OperationIds) {
    return this.read(actor, 'inventory', this.inventory.getTransferFacts, input);
  }
  public getReportJournal(actor: WorkspacePrincipal, input: SettlementScope) {
    return this.read(actor, 'settlements', this.settlements.getReportJournal, input);
  }
  public getDocument(actor: WorkspacePrincipal, input: HandoverKey) {
    return this.read(actor, 'documents', this.documents.getDocument, input);
  }
}
