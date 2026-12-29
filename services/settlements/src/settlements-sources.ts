import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  billingContext,
  receiptStatusContext,
  commerceGrpc,
  inventoryGrpc,
  maxReceipts,
} from '@retcon/contracts';
import type {
  BillingRequest,
  BillingBatch,
  ReceiptQuery,
  ReceiptStatuses,
  ReceiptStatus,
  SettlementScope,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { fail, missing } from './rules';

export const COMMERCE = Symbol('Settlements commerce');
export const INVENTORY = Symbol('Settlements receipts');
type Read<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface Billing {
  getBillingBatch: Read<BillingRequest, BillingBatch>;
}
interface Stock {
  getReceiptStatuses: Read<ReceiptQuery, ReceiptStatuses>;
}

@Injectable()
export class SettlementsSources implements OnModuleInit {
  private commerce!: Billing;
  private stock!: Stock;
  public constructor(
    @Inject(COMMERCE) private readonly commerceClient: ClientGrpc,
    @Inject(INVENTORY) private readonly inventory: ClientGrpc,
    private readonly config: ConfigService,
  ) {}
  public onModuleInit() {
    this.commerce = this.commerceClient.getService<Billing>(commerceGrpc.service);
    this.stock = this.inventory.getService<Stock>(inventoryGrpc.service);
  }

  private async read<I, O>(
    actor: WorkspacePrincipal,
    method: Read<I, O>,
    input: I,
    service: 'commerce' | 'inventory' = 'commerce',
  ): Promise<O> {
    const metadata = new Metadata();
    const context = service === 'commerce' ? billingContext : receiptStatusContext;
    metadata.set(
      context.metadataKey,
      signRpcActor(actor, this.config.getOrThrow<Buffer>(service + '.key'), context),
    );
    try {
      return await firstValueFrom(method(input, metadata, { deadline: Date.now() + 3000 }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED) missing();
      if (code === status.INVALID_ARGUMENT) fail(status.INVALID_ARGUMENT, 'Invalid reference');
      fail(status.UNAVAILABLE, 'Settlements dependency unavailable');
    }
  }

  public billing(actor: WorkspacePrincipal, input: BillingRequest) {
    return this.read(actor, this.commerce.getBillingBatch, input);
  }

  public async statuses(actor: WorkspacePrincipal, scope: SettlementScope, ids: string[]) {
    const states = new Map<string, ReceiptStatus>();
    for (let i = 0; i < ids.length; i += maxReceipts) {
      const operationIds = ids.slice(i, i + maxReceipts);
      const { items } = await this.read(
        actor,
        this.stock.getReceiptStatuses,
        { linkId: scope.linkId, siteId: scope.siteId, operationIds },
        'inventory',
      );
      const expected = new Set(operationIds);
      for (const item of items) {
        if (!expected.delete(item.receiptId)) missing();
        states.set(item.receiptId, item);
      }
      if (expected.size) missing();
    }
    return states;
  }
}
