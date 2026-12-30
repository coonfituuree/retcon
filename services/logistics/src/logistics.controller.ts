import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { logisticsGrpc, trackingLogisticsContext } from '@retcon/contracts';
import type {
  VehicleWrite,
  TrackingLookup,
  FleetQuery,
  TripPlan,
  TripAction,
  TripKey,
  TripQuery,
  VisitQuery,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { LogisticsQueries } from './logistics-queries';
import { LogisticsService } from './logistics.service';

@Controller()
export class LogisticsController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: LogisticsService,
    private readonly queries: LogisticsQueries,
  ) {}
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(logisticsGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('logisticsKey'),
      logisticsGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid logistics context',
      });
    return actor;
  }
  @GrpcMethod(logisticsGrpc.service, 'ResolveTracking')
  public resolveTracking(input: TrackingLookup, metadata: Metadata) {
    const key = this.config.get<Buffer>('trackingKey');
    const actor =
      key &&
      verifyRpcActor(
        metadata.get(trackingLogisticsContext.metadataKey),
        key,
        trackingLogisticsContext,
      );
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Invalid tracking context' });
    return this.queries.resolveTracking(actor, input);
  }

  @GrpcMethod(logisticsGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(logisticsGrpc.service, 'SaveVehicle')
  public saveVehicle(input: VehicleWrite, metadata: Metadata) {
    return this.service.saveVehicle(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'ListVehicles')
  public listVehicles(input: FleetQuery, metadata: Metadata) {
    return this.queries.listVehicles(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'PlanTrip')
  public planTrip(input: TripPlan, metadata: Metadata) {
    return this.service.planTrip(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'ChangeTrip')
  public changeTrip(input: TripAction, metadata: Metadata) {
    return this.service.changeTrip(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'GetTrip')
  public getTrip(input: TripKey, metadata: Metadata) {
    return this.queries.getTrip(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'ListTrips')
  public listTrips(input: TripQuery, metadata: Metadata) {
    return this.queries.listTrips(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'TripHistoryLog')
  public tripHistoryLog(input: TripKey, metadata: Metadata) {
    return this.queries.tripHistoryLog(this.actor(metadata), input);
  }

  @GrpcMethod(logisticsGrpc.service, 'ListVisits')
  public listVisits(input: VisitQuery, metadata: Metadata) {
    return this.queries.listVisits(this.actor(metadata), input);
  }
}
