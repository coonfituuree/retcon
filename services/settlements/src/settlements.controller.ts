import { reportingSettlementsContext } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { settlementsGrpc } from '@retcon/contracts';
import type { SettlementScope, SettlementCommand, SettlementQuery } from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { SettlementsService } from './settlements.service';

@Controller()
export class SettlementsController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: SettlementsService,
  ) {}
  private reportingActor(metadata: Metadata) {
    const values = metadata.get(reportingSettlementsContext.metadataKey);
    const key = this.config.get<Buffer>('reportingKey');
    const actor = key && verifyRpcActor(values, key, reportingSettlementsContext);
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

  @GrpcMethod(settlementsGrpc.service, 'GetReportJournal')
  public getReportJournal(input: SettlementScope, metadata: Metadata) {
    return this.service.reportJournal(this.reportingActor(metadata), input);
  }
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(settlementsGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('settlementsKey'),
      settlementsGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid settlements context',
      });
    return actor;
  }
  @GrpcMethod(settlementsGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(settlementsGrpc.service, 'GetStatement')
  public statement(input: SettlementQuery, metadata: Metadata) {
    return this.service.statement(this.actor(metadata), input);
  }

  @GrpcMethod(settlementsGrpc.service, 'PostEntry')
  public post(input: SettlementCommand, metadata: Metadata) {
    return this.service.post(this.actor(metadata), input);
  }
}
