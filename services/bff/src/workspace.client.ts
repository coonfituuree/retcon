import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions, Client } from '@grpc/grpc-js';
import {
  BadGatewayException,
  BadRequestException,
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
import { workspaceGrpc } from '@retcon/contracts';
import type {
  GetWorkspaceRequest,
  PartnerOrganizations,
  Workspace,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const AUTH_GRPC_CLIENT = Symbol('Auth gRPC client');

interface WorkspaceGrpcClient {
  resolvePartner(
    request: { sellerId: string },
    metadata: Metadata,
    options: CallOptions,
  ): Observable<PartnerOrganizations>;
  getWorkspace(
    request: GetWorkspaceRequest,
    metadata: Metadata,
    options: CallOptions,
  ): Observable<Workspace>;
}

@Injectable()
export class WorkspaceClient implements OnModuleInit {
  private service!: WorkspaceGrpcClient;
  private channel!: Client;

  public constructor(
    @Inject(AUTH_GRPC_CLIENT) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {}

  public onModuleInit() {
    this.service = this.client.getService<WorkspaceGrpcClient>(workspaceGrpc.service);
    this.channel = this.client.getClientByServiceName<Client>(workspaceGrpc.service);
  }

  public async getWorkspace(actor: WorkspacePrincipal, input: GetWorkspaceRequest) {
    return this.call(actor, (metadata, options) =>
      this.service.getWorkspace(input, metadata, options),
    );
  }

  public resolvePartner(actor: WorkspacePrincipal, sellerId: string) {
    return this.call(actor, (metadata, options) =>
      this.service.resolvePartner({ sellerId }, metadata, options),
    );
  }

  private async call<T>(
    actor: WorkspacePrincipal,
    invoke: (metadata: Metadata, options: CallOptions) => Observable<T>,
  ): Promise<T> {
    const proof = signRpcActor(
      actor,
      this.config.getOrThrow<Buffer>('workspaceRpc.key'),
      workspaceGrpc,
    );
    const metadata = new Metadata();
    metadata.set(workspaceGrpc.metadataKey, proof);
    try {
      return await firstValueFrom(invoke(metadata, { deadline: this.deadline() }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid workspace request');
        case status.NOT_FOUND:
          throw new NotFoundException('Partner organization unavailable');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Access denied');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Workspace service timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Workspace service unavailable');
        default:
          throw new BadGatewayException('Workspace service request failed');
      }
    }
  }

  public async readiness() {
    await new Promise<void>((resolve, reject) => {
      this.channel.waitForReady(this.deadline(), (error) => {
        if (error) reject(new ServiceUnavailableException('Workspace service unavailable'));
        else resolve();
      });
    });
  }

  private deadline() {
    return new Date(Date.now() + this.config.getOrThrow<number>('workspaceRpc.timeoutMs'));
  }
}
