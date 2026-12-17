import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { registryGrpc } from '@retcon/contracts';
import type {
  ChangePartnerLinkRequest,
  GetPartnerLinkRequest,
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
  constructor(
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

  @GrpcMethod(registryGrpc.service, 'InvitePartner')
  invitePartner(input: InvitePartnerRequest, metadata: Metadata) {
    return this.links.invite(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'ChangePartnerLink')
  changePartnerLink(input: ChangePartnerLinkRequest, metadata: Metadata) {
    return this.links.change(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'ListPartnerLinks')
  listPartnerLinks(input: ListPartnerLinksRequest, metadata: Metadata) {
    return this.links.list(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'GetPartnerLink')
  getPartnerLink(input: GetPartnerLinkRequest, metadata: Metadata) {
    return this.links.get(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'Check')
  check() {
    return this.registry.check();
  }

  @GrpcMethod(registryGrpc.service, 'ListEntries')
  list(input: ListEntriesRequest, metadata: Metadata) {
    return this.registry.list(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'GetEntry')
  get(input: EntryKey, metadata: Metadata) {
    return this.registry.get(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'CreateEntry')
  create(input: CreateEntryRequest, metadata: Metadata) {
    return this.registry.save(this.actor(metadata), input);
  }

  @GrpcMethod(registryGrpc.service, 'ReplaceEntry')
  replace(input: ReplaceEntryRequest, metadata: Metadata) {
    if (!input.id)
      throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Entry ID required' });
    return this.registry.save(this.actor(metadata), input);
  }
}
