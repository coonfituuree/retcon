import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { registryGrpc } from '@retcon/contracts';
import type {
  ChangePartnerLinkRequest,
  GetPartnerLinkRequest,
  InvitePartnerRequest,
  ListPartnerLinksRequest,
  PartnerLink,
  PartnerLinkPage,
  PartnerLinkDetails,
  CreateEntryRequest,
  EntryKey,
  EntryPage,
  ListEntriesRequest,
  RegistryEntry,
  ReplaceEntryRequest,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const REGISTRY_GRPC_CLIENT = Symbol('Registry gRPC');
type Unary<Input, Output> = (
  request: Input,
  metadata: Metadata,
  options: CallOptions,
) => Observable<Output>;
interface RegistryRpc {
  listEntries: Unary<ListEntriesRequest, EntryPage>;
  getEntry: Unary<EntryKey, RegistryEntry>;
  createEntry: Unary<CreateEntryRequest, RegistryEntry>;
  replaceEntry: Unary<ReplaceEntryRequest, RegistryEntry>;
  invitePartner: Unary<InvitePartnerRequest, PartnerLink>;
  changePartnerLink: Unary<ChangePartnerLinkRequest, PartnerLink>;
  listPartnerLinks: Unary<ListPartnerLinksRequest, PartnerLinkPage>;
  getPartnerLink: Unary<GetPartnerLinkRequest, PartnerLinkDetails>;
  check: Unary<object, { ready: boolean }>;
}

function rpcError(error: unknown, scope: 'directory' | 'partner') {
  const partner = scope === 'partner';
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case status.INVALID_ARGUMENT:
      return new BadRequestException('Invalid fields for this registry');
    case status.PERMISSION_DENIED:
      return new ForbiddenException(
        partner ? 'Partner action not permitted' : 'Administrator required',
      );
    case status.NOT_FOUND:
      return new NotFoundException(
        partner ? 'Partner link or site unavailable' : 'Registry entry not found',
      );
    case status.ALREADY_EXISTS:
      return new ConflictException(
        partner ? 'Open partner link already exists' : 'Code already registered',
      );
    case status.ABORTED:
      return new ConflictException(
        partner ? 'Partner link has changed' : 'Entry changed. Reload before editing.',
      );
    case status.FAILED_PRECONDITION:
      return new ConflictException('Check the counterparty, active sites and open partner links');
    case status.DEADLINE_EXCEEDED:
      return new GatewayTimeoutException('Registry timed out');
    case status.UNAVAILABLE:
      return new ServiceUnavailableException('Registry unavailable');
    default:
      return new BadGatewayException('Registry request failed');
  }
}

@Injectable()
export class RegistryClient implements OnModuleInit {
  private rpc!: RegistryRpc;
  private readonly key: Buffer | null;

  public constructor(
    @Inject(REGISTRY_GRPC_CLIENT) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('registryRpc.key') ?? null;
  }

  public onModuleInit() {
    this.rpc = this.client.getService<RegistryRpc>(registryGrpc.service);
  }

  private options(): CallOptions {
    return { deadline: Date.now() + this.config.getOrThrow<number>('registryRpc.timeoutMs') };
  }

  public async readiness() {
    if (!this.key) return;
    const result = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!result.ready) throw new ServiceUnavailableException('Registry unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    scope: 'directory' | 'partner' = 'directory',
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Registry is not configured');
    const metadata = new Metadata();
    metadata.set(registryGrpc.metadataKey, signRpcActor(actor, this.key, registryGrpc));
    try {
      return await firstValueFrom(method(input, metadata, this.options()));
    } catch (error) {
      throw rpcError(error, scope);
    }
  }

  public invitePartner(actor: WorkspacePrincipal, input: InvitePartnerRequest) {
    return this.call(this.rpc.invitePartner, actor, input, 'partner');
  }

  public changePartnerLink(actor: WorkspacePrincipal, input: ChangePartnerLinkRequest) {
    return this.call(this.rpc.changePartnerLink, actor, input, 'partner');
  }

  public listPartnerLinks(actor: WorkspacePrincipal, input: ListPartnerLinksRequest) {
    return this.call(this.rpc.listPartnerLinks, actor, input, 'partner');
  }

  public getPartnerLink(actor: WorkspacePrincipal, input: GetPartnerLinkRequest) {
    return this.call(this.rpc.getPartnerLink, actor, input, 'partner');
  }

  public list(actor: WorkspacePrincipal, input: ListEntriesRequest) {
    return this.call(this.rpc.listEntries, actor, input);
  }

  public get(actor: WorkspacePrincipal, input: EntryKey) {
    return this.call(this.rpc.getEntry, actor, input);
  }

  public create(actor: WorkspacePrincipal, input: CreateEntryRequest) {
    return this.call(this.rpc.createEntry, actor, input);
  }

  public replace(actor: WorkspacePrincipal, input: ReplaceEntryRequest) {
    return this.call(this.rpc.replaceEntry, actor, input);
  }
}
