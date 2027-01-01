import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  commerceInventoryContext,
  commerceRegistryContext,
  inventoryGrpc,
  registryGrpc,
} from '@retcon/contracts';
import type {
  CatalogInput,
  CatalogItem,
  EntryKey,
  GetPartnerLinkRequest,
  InventoryReceipt,
  PartnerLinkDetails,
  PartnerAccessRequest,
  PartnerAccessPage,
  ReceiptQuery,
  RegistryEntry,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { check, conflict, fail, missing } from './rules';

export const REGISTRY = Symbol('Commerce directory');
export const INVENTORY = Symbol('Commerce receipts');
type Read<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface Directory {
  getPartnerAccess: Read<PartnerAccessRequest, PartnerAccessPage>;
  getPartnerLink: Read<GetPartnerLinkRequest, PartnerLinkDetails>;
  getEntry: Read<EntryKey, RegistryEntry>;
}
interface Stock {
  getCommerceReceipts: Read<ReceiptQuery, { items: InventoryReceipt[] }>;
}

@Injectable()
export class CommerceSources implements OnModuleInit {
  private directory!: Directory;
  private stock!: Stock;
  public constructor(
    @Inject(REGISTRY) private readonly registry: ClientGrpc,
    @Inject(INVENTORY) private readonly inventory: ClientGrpc,
    private readonly config: ConfigService,
  ) {}
  public onModuleInit() {
    this.directory = this.registry.getService<Directory>(registryGrpc.service);
    this.stock = this.inventory.getService<Stock>(inventoryGrpc.service);
  }

  private async read<I, O>(
    actor: WorkspacePrincipal,
    method: Read<I, O>,
    input: I,
    service: 'directory' | 'inventory' = 'directory',
  ): Promise<O> {
    const metadata = new Metadata();
    const context = service === 'directory' ? commerceRegistryContext : commerceInventoryContext;
    metadata.set(
      context.metadataKey,
      signRpcActor(actor, this.config.getOrThrow<Buffer>(service + '.key'), context),
    );
    try {
      return await firstValueFrom(
        method(input, metadata, { deadline: Date.now() + (service === 'directory' ? 1500 : 3000) }),
      );
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED) missing();
      if (code === status.INVALID_ARGUMENT) fail(status.INVALID_ARGUMENT, 'Invalid reference');
      fail(status.UNAVAILABLE, 'Commerce dependency unavailable');
    }
  }

  public async billingScope(actor: WorkspacePrincipal, linkId: string, siteId: string) {
    const { items } = await this.read(actor, this.directory.getPartnerAccess, {
      linkIds: [linkId],
    });
    const grant = items.find((l) => l.linkId === linkId && l.siteIds.includes(siteId));
    if (
      !grant ||
      ![grant.supplierId, grant.sellerId].includes(actor.tenantId) ||
      !(grant.state === 'ACTIVE' || (grant.state === 'REVOKED' && actor.role !== 'OPERATOR'))
    )
      missing();
    return grant;
  }

  public async scope(actor: WorkspacePrincipal, linkId: string) {
    const result = await this.read(actor, this.directory.getPartnerLink, { id: linkId });
    const { link, sites } = result;
    if (
      !link ||
      link.id !== linkId ||
      link.state !== 'ACTIVE' ||
      ![link.supplierId, link.sellerId].includes(actor.tenantId) ||
      !sites.length
    )
      missing();
    return result;
  }

  public async catalog(actor: WorkspacePrincipal, entries: CatalogInput[]): Promise<CatalogItem[]> {
    const result: CatalogItem[] = [];
    // Limit simultaneous directory reads for a large catalog.
    for (let i = 0; i < entries.length; i += 8) {
      const batch = await Promise.all(
        entries.slice(i, i + 8).map(async (input) => {
          const record = await this.read(actor, this.directory.getEntry, {
            id: input.entryId,
            kind: input.kind,
          });
          if (record.id !== input.entryId || record.kind !== input.kind) missing();
          if (!record.active) conflict('Archived catalog entry');
          const { code, name, unit, returnPolicy } = record.fields;
          if (returnPolicy === 'RETURNABLE') {
            check(input.returnDays !== undefined && input.depositMinor !== undefined);
          } else check(input.returnDays === undefined && input.depositMinor === undefined);
          return { ...input, code, name, unit, returnPolicy };
        }),
      );
      result.push(...batch);
    }
    return result;
  }

  public async receipts(actor: WorkspacePrincipal, input: ReceiptQuery) {
    const { items } = await this.read(actor, this.stock.getCommerceReceipts, input, 'inventory');
    const expected = new Set(input.operationIds);
    if (items.length !== expected.size || items.some((r) => !expected.delete(r.operationId)))
      missing();
    return items;
  }
}
