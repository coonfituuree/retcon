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
import { logisticsGrpc } from '@retcon/contracts';
import type {
  WorkspacePrincipal,
  VehicleWrite,
  Vehicle,
  FleetQuery,
  FleetPage,
  TripPlan,
  Trip,
  TripAction,
  TripKey,
  TripQuery,
  TripPage,
  TripHistory,
  VisitQuery,
  VisitPage,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const LOGISTICS = Symbol('Logistics gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface LogisticsRpc {
  saveVehicle: Unary<VehicleWrite, Vehicle>;
  listVehicles: Unary<FleetQuery, FleetPage>;
  planTrip: Unary<TripPlan, Trip>;
  changeTrip: Unary<TripAction, Trip>;
  getTrip: Unary<TripKey, Trip>;
  listTrips: Unary<TripQuery, TripPage>;
  tripHistoryLog: Unary<TripKey, TripHistory>;
  listVisits: Unary<VisitQuery, VisitPage>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class LogisticsClient implements OnModuleInit {
  private rpc!: LogisticsRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(LOGISTICS) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('logisticsRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<LogisticsRpc>(logisticsGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('logisticsRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Logistics unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Logistics is not configured');
    const metadata = new Metadata();
    metadata.set(logisticsGrpc.metadataKey, signRpcActor(actor, this.key, logisticsGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid logistics fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Logistics action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Trip, order, driver or vehicle unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation, registration or order line already assigned');
        case status.ABORTED:
          throw new ConflictException('Vehicle or trip version changed');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Check trip state, schedule, cargo and availability');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Logistics timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Logistics dependency unavailable');
        default:
          throw new BadGatewayException('Logistics request failed');
      }
    }
  }

  public saveVehicle(actor: WorkspacePrincipal, input: VehicleWrite) {
    return this.call(this.rpc.saveVehicle, actor, input);
  }
  public listVehicles(actor: WorkspacePrincipal, input: FleetQuery) {
    return this.call(this.rpc.listVehicles, actor, input);
  }
  public planTrip(actor: WorkspacePrincipal, input: TripPlan) {
    return this.call(this.rpc.planTrip, actor, input);
  }
  public changeTrip(actor: WorkspacePrincipal, input: TripAction) {
    return this.call(this.rpc.changeTrip, actor, input);
  }
  public getTrip(actor: WorkspacePrincipal, input: TripKey) {
    return this.call(this.rpc.getTrip, actor, input);
  }
  public listTrips(actor: WorkspacePrincipal, input: TripQuery) {
    return this.call(this.rpc.listTrips, actor, input);
  }
  public tripHistoryLog(actor: WorkspacePrincipal, input: TripKey) {
    return this.call(this.rpc.tripHistoryLog, actor, input);
  }
  public listVisits(actor: WorkspacePrincipal, input: VisitQuery) {
    return this.call(this.rpc.listVisits, actor, input);
  }
}
