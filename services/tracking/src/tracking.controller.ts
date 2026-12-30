import { notificationsTrackingContext } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { trackingGrpc } from '@retcon/contracts';
import type {
  SessionChange,
  PositionBatch,
  ActiveTripKey,
  ApproachKey,
  ApproachCheck,
  PositionHistoryQuery,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { TrackingService } from './tracking.service';

@Controller()
export class TrackingController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: TrackingService,
  ) {}
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(trackingGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('trackingKey'),
      trackingGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid tracking context',
      });
    return actor;
  }
  @GrpcMethod(trackingGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(trackingGrpc.service, 'ChangeSession')
  public changeSession(input: SessionChange, metadata: Metadata) {
    return this.service.changeSession(this.actor(metadata), input);
  }

  @GrpcMethod(trackingGrpc.service, 'IngestPositions')
  public ingestPositions(input: PositionBatch, metadata: Metadata) {
    return this.service.ingestPositions(this.actor(metadata), input);
  }

  @GrpcMethod(trackingGrpc.service, 'GetLatest')
  public getLatest(input: ActiveTripKey, metadata: Metadata) {
    return this.service.getLatest(this.actor(metadata), input);
  }

  private notificationsActor(metadata: Metadata) {
    const values = metadata.get(notificationsTrackingContext.metadataKey);
    if (!values.length) return null;
    const key = this.config.get<Buffer>('notificationsKey');
    const actor = key && verifyRpcActor(values, key, notificationsTrackingContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid notifications context',
      });
    return actor;
  }

  @GrpcMethod(trackingGrpc.service, 'CheckApproach')
  public async checkApproach(input: ApproachCheck, metadata: Metadata) {
    const actor = this.notificationsActor(metadata);
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Notifications required' });
    const view = await this.service.getApproach(actor, input, input.sourceId);
    return { expiresAt: view.expiresAt, active: view.status === 'LIVE' };
  }

  @GrpcMethod(trackingGrpc.service, 'GetApproach')
  public getApproach(input: ApproachKey, metadata: Metadata) {
    return this.service.getApproach(this.actor(metadata), input);
  }

  @GrpcMethod(trackingGrpc.service, 'ListPositions')
  public listPositions(input: PositionHistoryQuery, metadata: Metadata) {
    return this.service.listPositions(this.actor(metadata), input);
  }
}
