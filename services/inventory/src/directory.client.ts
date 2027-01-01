import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RpcException } from '@nestjs/microservices';
import type { ClientGrpc } from '@nestjs/microservices';
import { inventoryRegistryContext, registryGrpc, maxAccessLinks } from '@retcon/contracts';
import type {
  EntryKey,
  PartnerAccessRequest,
  PartnerAccessPage,
  GetPartnerLinkRequest,
  PartnerLinkDetails,
  RegistryEntry,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const REGISTRY = Symbol('Inventory directory');
type Read<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface Directory {
  getPartnerAccess: Read<PartnerAccessRequest, PartnerAccessPage>;
  getEntry: Read<EntryKey, RegistryEntry>;
  getPartnerLink: Read<GetPartnerLinkRequest, PartnerLinkDetails>;
}

@Injectable()
export class DirectoryClient implements OnModuleInit {
  private rpc!: Directory;
  public constructor(
    @Inject(REGISTRY) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {}
  public onModuleInit() {
    this.rpc = this.client.getService<Directory>(registryGrpc.service);
  }

  private async call<I, O>(actor: WorkspacePrincipal, method: Read<I, O>, input: I) {
    const metadata = new Metadata();
    metadata.set(
      inventoryRegistryContext.metadataKey,
      signRpcActor(
        actor,
        this.config.getOrThrow<Buffer>('directory.key'),
        inventoryRegistryContext,
      ),
    );
    try {
      return await firstValueFrom(method(input, metadata, { deadline: Date.now() + 1300 }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED)
        throw new RpcException({ code: status.NOT_FOUND, message: 'Directory record unavailable' });
      throw new RpcException({ code: status.UNAVAILABLE, message: 'Registry unavailable' });
    }
  }

  public async entry(actor: WorkspacePrincipal, kind: 'sites' | 'container-types', id: string) {
    const entry = await this.call(actor, this.rpc.getEntry, { kind, id });
    if (
      !entry.active ||
      (kind === 'sites' && entry.fields.counterpartyId) ||
      (kind === 'container-types' && !entry.fields.returnPolicy)
    ) {
      throw new RpcException({
        code: status.FAILED_PRECONDITION,
        message: 'An active type or internal site is required',
      });
    }
    return entry.fields;
  }

  public async activeLinks(actor: WorkspacePrincipal, ids: string[]) {
    const active: string[] = [];
    for (let i = 0; i < ids.length; i += maxAccessLinks) {
      const linkIds = ids.slice(i, i + maxAccessLinks);
      const { items } = await this.call(actor, this.rpc.getPartnerAccess, { linkIds });
      for (const grant of items) {
        if (grant.state === 'ACTIVE' && [grant.supplierId, grant.sellerId].includes(actor.tenantId))
          active.push(grant.linkId);
      }
    }
    return active;
  }

  public async settlementScope(actor: WorkspacePrincipal, id: string, siteId: string) {
    const { items } = await this.call(actor, this.rpc.getPartnerAccess, { linkIds: [id] });
    const link = items.find((l) => l.linkId === id && l.siteIds.includes(siteId));
    if (
      !link ||
      ![link.sellerId, link.supplierId].includes(actor.tenantId) ||
      !(link.state === 'ACTIVE' || (link.state === 'REVOKED' && actor.role !== 'OPERATOR'))
    )
      throw new RpcException({ code: status.NOT_FOUND, message: 'Settlement scope unavailable' });
    return { ownerId: link.supplierId, sellerId: link.sellerId };
  }

  public async scope(actor: WorkspacePrincipal, id: string, siteId?: string) {
    const result = await this.call(actor, this.rpc.getPartnerLink, { id, siteId });
    const { link, sites } = result;
    if (
      !link ||
      link.state !== 'ACTIVE' ||
      link.id !== id ||
      ![link.sellerId, link.supplierId].includes(actor.tenantId) ||
      !sites.length ||
      (siteId && !sites.some((site) => site.id === siteId))
    )
      throw new RpcException({ code: status.NOT_FOUND, message: 'Partner scope unavailable' });
    return {
      ownerId: link.supplierId,
      sellerId: link.sellerId,
      seller: link.sellerId === actor.tenantId,
      siteIds: sites.map((site) => site.id),
    };
  }
}
