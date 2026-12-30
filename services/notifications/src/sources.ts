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
  ReceiptQuery,
  ReceiptStatuses,
  GetPartnerLinkRequest,
  PartnerLinkDetails,
  ApproachCheck,
} from '@retcon/contracts';
import {
  inventoryGrpc,
  notificationsInventoryContext,
  registryGrpc,
  notificationsRegistryContext,
  trackingGrpc,
  notificationsTrackingContext,
} from '@retcon/contracts';
interface ApproachStatus {
  active: boolean;
  expiresAt?: string;
}
type Rpc<I, O> = (q: I, meta: Metadata, opts: CallOptions) => Observable<O>;
const contexts = {
  inventory: notificationsInventoryContext,
  registry: notificationsRegistryContext,
  tracking: notificationsTrackingContext,
};
@Injectable()
export class NotificationsSources implements OnModuleInit {
  private inventory!: { getReceiptStatuses: Rpc<ReceiptQuery, ReceiptStatuses> };
  private registry!: { getPartnerLink: Rpc<GetPartnerLinkRequest, PartnerLinkDetails> };
  private tracking!: { checkApproach: Rpc<ApproachCheck, ApproachStatus> };
  public constructor(
    private readonly config: ConfigService,
    @Inject('inventory') private readonly inventoryClient: ClientGrpc,
    @Inject('registry') private readonly registryClient: ClientGrpc,
    @Inject('tracking') private readonly trackingClient: ClientGrpc,
  ) {}
  public onModuleInit() {
    this.inventory = this.inventoryClient.getService(inventoryGrpc.service);
    this.registry = this.registryClient.getService(registryGrpc.service);
    this.tracking = this.trackingClient.getService(trackingGrpc.service);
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
      return await firstValueFrom(method(input, meta, { deadline: Date.now() + 5000 }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED)
        throw new RpcException({ code: status.NOT_FOUND, message: 'Record unavailable' });
      if (code === status.INVALID_ARGUMENT)
        throw new RpcException({ code, message: 'Invalid reference' });
      throw new RpcException({ code: status.UNAVAILABLE, message: 'Dependency unavailable' });
    }
  }
  public getReceiptStatuses(actor: WorkspacePrincipal, input: ReceiptQuery) {
    return this.read(actor, 'inventory', this.inventory.getReceiptStatuses, input);
  }
  public getPartnerLink(actor: WorkspacePrincipal, input: GetPartnerLinkRequest) {
    return this.read(actor, 'registry', this.registry.getPartnerLink, input);
  }
  public checkApproach(actor: WorkspacePrincipal, input: ApproachCheck) {
    return this.read(actor, 'tracking', this.tracking.checkApproach, input);
  }
}
