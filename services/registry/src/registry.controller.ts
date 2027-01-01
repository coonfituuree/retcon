import { notificationsRegistryContext } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { commerceRegistryContext, inventoryRegistryContext, registryGrpc } from '@retcon/contracts';
import type {
  ChangePartnerLinkRequest,
  GetPartnerLinkRequest,
  PartnerAccessRequest,
  InvitePartnerRequest,
  ListPartnerLinksRequest,
  CreateEntryRequest,
  EntryKey,
  ListEntriesRequest,
  ReplaceEntryRequest,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { PartnerLinksService } from './partner-links/partner-links.service';
import { RegistryService } from './registry.service';

@Controller()
export class RegistryController {
  public constructor(
    private readonly config: ConfigService,
    private readonly registry: RegistryService,
    private readonly links: PartnerLinksService,
  ) {}

  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(registryGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('registryRpc.key'),
      registryGrpc,
    );
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Invalid registry context' });
    return actor;
  }

  private readActor(metadata: Metadata) {
    const commerce = metadata.get(commerceRegistryContext.metadataKey);
    if (commerce.length) {
      const key = this.config.get<Buffer>('registryRpc.commerceKey');
      const actor = key && verifyRpcActor(commerce, key, commerceRegistryContext);
      if (!actor)
        throw new RpcException({
          code: status.UNAUTHENTICATED,
          message: 'Invalid commerce context',
        });
      return actor;
    }
    const values = metadata.get(inventoryRegistryContext.metadataKey);
    if (!values.length) return this.actor(metadata);
    const key = this.config.get<Buffer>('registryRpc.inventoryKey');
    const actor = key && verifyRpcActor(values, key, inventoryRegistryContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid inventory context',
      });
    return actor;
  }

  @GrpcMethod(registryGrpc.service, 'InvitePartner')
  public invitePartner(input: InvitePartnerRequest, metadata: Metadata) {
    return this.links.invite(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'ChangePartnerLink')
  public changePartnerLink(input: ChangePartnerLinkRequest, metadata: Metadata) {
    return this.links.change(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'ListPartnerLinks')
  public listPartnerLinks(input: ListPartnerLinksRequest, metadata: Metadata) {
    return this.links.list(this.actor(metadata), input);
  }

  private notificationsActor(metadata: Metadata) {
    const values = metadata.get(notificationsRegistryContext.metadataKey);
    if (!values.length) return null;
    const key = this.config.get<Buffer>('registryRpc.notificationsKey');
    const actor = key && verifyRpcActor(values, key, notificationsRegistryContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid notifications context',
      });
    return actor;
  }

  @GrpcMethod(registryGrpc.service, 'GetPartnerAccess')
  public getPartnerAccess(input: PartnerAccessRequest, metadata: Metadata) {
    if (
      !metadata.get(inventoryRegistryContext.metadataKey).length &&
      !metadata.get(commerceRegistryContext.metadataKey).length
    )
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Internal caller required' });
    return this.links.access(this.readActor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'GetPartnerLink')
  public getPartnerLink(input: GetPartnerLinkRequest, metadata: Metadata) {
    return this.links.get(this.notificationsActor(metadata) ?? this.readActor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'Check')
  public check() {
    return this.registry.check();
  }

  @GrpcMethod(registryGrpc.service, 'ListEntries')
  public list(input: ListEntriesRequest, metadata: Metadata) {
    return this.registry.list(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'GetEntry')
  public get(input: EntryKey, metadata: Metadata) {
    const actor = this.readActor(metadata);
    if (
      metadata.get(commerceRegistryContext.metadataKey).length &&
      input.kind !== 'products' &&
      input.kind !== 'container-types'
    ) {
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Catalog entry required' });
    }
    return this.registry.get(actor, input);
  }

  @GrpcMethod(registryGrpc.service, 'CreateEntry')
  public create(input: CreateEntryRequest, metadata: Metadata) {
    return this.registry.save(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'ReplaceEntry')
  public replace(input: ReplaceEntryRequest, metadata: Metadata) {
    if (!input.id)
      throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Entry ID required' });
    return this.registry.save(this.actor(metadata), input);
  }
}
