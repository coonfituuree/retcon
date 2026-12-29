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
import { settlementsGrpc } from '@retcon/contracts';
import type {
  SettlementEntry,
  SettlementQuery,
  SettlementCommand,
  Statement,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const SETTLEMENTS = Symbol('Settlements gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface SettlementsRpc {
  getStatement: Unary<SettlementQuery, Statement>;
  postEntry: Unary<SettlementCommand, SettlementEntry>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class SettlementsClient implements OnModuleInit {
  private rpc!: SettlementsRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(SETTLEMENTS) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('settlementsRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<SettlementsRpc>(settlementsGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('settlementsRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Settlements unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Settlements is not configured');
    const metadata = new Metadata();
    metadata.set(settlementsGrpc.metadataKey, signRpcActor(actor, this.key, settlementsGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid settlements fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Settlements action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Settlement scope or target unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation or payment reference already used');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Check the available balance and receipt state');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Settlements timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Settlements dependency unavailable');
        default:
          throw new BadGatewayException('Settlements request failed');
      }
    }
  }

  public statement(actor: WorkspacePrincipal, input: SettlementQuery) {
    return this.call(this.rpc.getStatement, actor, input);
  }
  public post(actor: WorkspacePrincipal, input: SettlementCommand) {
    return this.call(this.rpc.postEntry, actor, input);
  }
}
