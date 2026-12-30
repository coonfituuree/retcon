import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { reportingGrpc } from '@retcon/contracts';
import type { ReportPeriod, AccountPeriod, HandoverKey, ComparisonQuery } from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { ReportingService } from './reporting.service';

@Controller()
export class ReportingController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: ReportingService,
  ) {}
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(reportingGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('reportingKey'),
      reportingGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid reporting context',
      });
    if (actor.role === 'OPERATOR')
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'Administrator or auditor required',
      });
    return actor;
  }
  @GrpcMethod(reportingGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(reportingGrpc.service, 'Containers')
  public containers(input: ReportPeriod, metadata: Metadata) {
    return this.service.containers(this.actor(metadata), input);
  }
  @GrpcMethod(reportingGrpc.service, 'Statement')
  public statement(input: AccountPeriod, metadata: Metadata) {
    return this.service.statement(this.actor(metadata), input);
  }
  @GrpcMethod(reportingGrpc.service, 'HandoverAudit')
  public handoverAudit(input: HandoverKey, metadata: Metadata) {
    return this.service.handoverAudit(this.actor(metadata), input);
  }
  @GrpcMethod(reportingGrpc.service, 'CompareSync')
  public compareSync(input: ComparisonQuery, metadata: Metadata) {
    return this.service.compareSync(this.actor(metadata), input);
  }
}
