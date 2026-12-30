import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { logisticsGrpc, trackingLogisticsContext } from '@retcon/contracts';
import type { TrackingLookup, TrackingScope, WorkspacePrincipal } from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { fail, missing } from './positions';

export const LOGISTICS = Symbol('Tracking access');
interface LogisticsRpc {
  resolveTracking(
    key: TrackingLookup,
    metadata: Metadata,
    options: CallOptions,
  ): Observable<TrackingScope>;
}

@Injectable()
export class TripAccess implements OnModuleInit {
  private rpc!: LogisticsRpc;
  public constructor(
    @Inject(LOGISTICS) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {}
  public onModuleInit() {
    this.rpc = this.client.getService<LogisticsRpc>(logisticsGrpc.service);
  }
  public async resolve(actor: WorkspacePrincipal, key: TrackingLookup) {
    const metadata = new Metadata();
    metadata.set(
      trackingLogisticsContext.metadataKey,
      signRpcActor(
        actor,
        this.config.getOrThrow<Buffer>('logistics.key'),
        trackingLogisticsContext,
      ),
    );
    try {
      return await firstValueFrom(
        this.rpc.resolveTracking(key, metadata, { deadline: Date.now() + 6000 }),
      );
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED) missing();
      if (code === status.INVALID_ARGUMENT) fail(status.INVALID_ARGUMENT, 'Invalid tracking key');
      fail(status.UNAVAILABLE, 'Trip lookup failed');
    }
  }
}
