import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { trackingGrpc } from '@retcon/contracts';
import type {
  WorkspacePrincipal,
  SessionChange,
  SessionInfo,
  PositionBatch,
  BatchResult,
  ActiveTripKey,
  TrackingView,
  ApproachKey,
  PositionHistoryQuery,
  PositionHistory,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const TRACKING = Symbol('Tracking gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface TrackingRpc {
  changeSession: Unary<SessionChange, SessionInfo>;
  ingestPositions: Unary<PositionBatch, BatchResult>;
  getLatest: Unary<ActiveTripKey, TrackingView>;
  getApproach: Unary<ApproachKey, TrackingView>;
  listPositions: Unary<PositionHistoryQuery, PositionHistory>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class TrackingClient implements OnModuleInit {
  private rpc!: TrackingRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(TRACKING) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('trackingRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<TrackingRpc>(trackingGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('trackingRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Tracking unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Tracking is not configured');
    const metadata = new Metadata();
    metadata.set(trackingGrpc.metadataKey, signRpcActor(actor, this.key, trackingGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.RESOURCE_EXHAUSTED:
          throw new HttpException('Position uploads too frequent', HttpStatus.TOO_MANY_REQUESTS);
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid tracking fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Tracking action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Tracking unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Sequence or operation already used');
        case status.ABORTED:
          throw new ConflictException('Tracking session changed');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Check active device, session or stop');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Tracking timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Tracking dependency unavailable');
        default:
          throw new BadGatewayException('Tracking request failed');
      }
    }
  }

  public changeSession(actor: WorkspacePrincipal, input: SessionChange) {
    return this.call(this.rpc.changeSession, actor, input);
  }
  public ingestPositions(actor: WorkspacePrincipal, input: PositionBatch) {
    return this.call(this.rpc.ingestPositions, actor, input);
  }
  public getLatest(actor: WorkspacePrincipal, input: ActiveTripKey) {
    return this.call(this.rpc.getLatest, actor, input);
  }
  public getApproach(actor: WorkspacePrincipal, input: ApproachKey) {
    return this.call(this.rpc.getApproach, actor, input);
  }
  public listPositions(actor: WorkspacePrincipal, input: PositionHistoryQuery) {
    return this.call(this.rpc.listPositions, actor, input);
  }
}
