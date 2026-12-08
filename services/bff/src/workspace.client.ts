import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions, Client } from '@grpc/grpc-js';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { workspaceGrpc } from '@retcon/contracts';
import type { GetWorkspaceRequest, Workspace, WorkspacePrincipal } from '@retcon/contracts';
import jwt from 'jsonwebtoken';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const AUTH_GRPC_CLIENT = Symbol('Auth gRPC client');

interface WorkspaceGrpcClient {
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

  constructor(
    @Inject(AUTH_GRPC_CLIENT) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    this.service = this.client.getService<WorkspaceGrpcClient>(workspaceGrpc.service);
    this.channel = this.client.getClientByServiceName<Client>(workspaceGrpc.service);
  }

  async getWorkspace(actor: WorkspacePrincipal, input: GetWorkspaceRequest) {
    const proof = jwt.sign(
      { tenantId: actor.tenantId, role: actor.role, requestId: actor.requestId },
      this.config.getOrThrow<Buffer>('workspaceRpc.key'),
      {
        algorithm: 'HS256',
        issuer: workspaceGrpc.issuer,
        audience: workspaceGrpc.audience,
        subject: actor.sub,
        expiresIn: workspaceGrpc.contextTtlSeconds,
      },
    );

    const metadata = new Metadata();
    metadata.set(workspaceGrpc.metadataKey, proof);
    try {
      return await firstValueFrom(
        this.service.getWorkspace(input, metadata, { deadline: this.deadline() }),
      );
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid workspace request');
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

  async readiness() {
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
