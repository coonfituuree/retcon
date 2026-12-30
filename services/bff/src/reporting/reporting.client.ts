import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  UnprocessableEntityException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { reportingGrpc } from '@retcon/contracts';
import type {
  WorkspacePrincipal,
  ReportPeriod,
  ContainerReport,
  AccountPeriod,
  AccountReport,
  HandoverKey,
  AuditReport,
  ComparisonQuery,
  ComparisonReport,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const REPORTING = Symbol('Reporting gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface ReportingRpc {
  containers: Unary<ReportPeriod, ContainerReport>;
  statement: Unary<AccountPeriod, AccountReport>;
  handoverAudit: Unary<HandoverKey, AuditReport>;
  compareSync: Unary<ComparisonQuery, ComparisonReport>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class ReportingClient implements OnModuleInit {
  private rpc!: ReportingRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(REPORTING) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('reportingRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<ReportingRpc>(reportingGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('reportingRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Reporting unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Reporting is not configured');
    const metadata = new Metadata();
    metadata.set(reportingGrpc.metadataKey, signRpcActor(actor, this.key, reportingGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.RESOURCE_EXHAUSTED:
          throw new UnprocessableEntityException('Report exceeds source limit');
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid reporting fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Reporting action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Reporting unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation already used');
        case status.ABORTED:
          throw new ConflictException('Observation does not match the recorded operation');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Report data does not reconcile');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Reporting timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Reporting dependency unavailable');
        default:
          throw new BadGatewayException('Reporting request failed');
      }
    }
  }

  public containers(actor: WorkspacePrincipal, input: ReportPeriod) {
    return this.call(this.rpc.containers, actor, input);
  }
  public statement(actor: WorkspacePrincipal, input: AccountPeriod) {
    return this.call(this.rpc.statement, actor, input);
  }
  public handoverAudit(actor: WorkspacePrincipal, input: HandoverKey) {
    return this.call(this.rpc.handoverAudit, actor, input);
  }
  public compareSync(actor: WorkspacePrincipal, input: ComparisonQuery) {
    return this.call(this.rpc.compareSync, actor, input);
  }
}
