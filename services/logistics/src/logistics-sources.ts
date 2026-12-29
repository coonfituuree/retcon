import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  logisticsAuthContext,
  logisticsCommerceContext,
  commerceGrpc,
  workspaceGrpc,
} from '@retcon/contracts';
import type {
  DriverInfo,
  OrderKey,
  CommerceOrder,
  EventQuery,
  CommercePage,
  OrderEvent,
  WorkspacePrincipal,
  TripStop,
  AcceptanceKey,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { fail, missing, ensure } from './rules';

export const COMMERCE = Symbol('Logistics commerce');
export const AUTH = Symbol('Logistics drivers');
type Read<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface Orders {
  getOrder: Read<OrderKey, CommerceOrder>;
  listOrderEvents: Read<EventQuery, CommercePage<OrderEvent>>;
}
interface Drivers {
  resolveDriver: Read<{ driverId: string }, DriverInfo>;
}

@Injectable()
export class LogisticsSources implements OnModuleInit {
  private commerce!: Orders;
  private drivers!: Drivers;
  public constructor(
    @Inject(COMMERCE) private readonly commerceClient: ClientGrpc,
    @Inject(AUTH) private readonly auth: ClientGrpc,
    private readonly config: ConfigService,
  ) {}
  public onModuleInit() {
    this.commerce = this.commerceClient.getService<Orders>(commerceGrpc.service);
    this.drivers = this.auth.getService<Drivers>(workspaceGrpc.service);
  }

  private async read<I, O>(
    actor: WorkspacePrincipal,
    method: Read<I, O>,
    input: I,
    service: 'commerce' | 'auth' = 'commerce',
  ): Promise<O> {
    const metadata = new Metadata();
    const context = service === 'commerce' ? logisticsCommerceContext : logisticsAuthContext;
    metadata.set(
      context.metadataKey,
      signRpcActor(actor, this.config.getOrThrow<Buffer>(service + '.key'), context),
    );
    try {
      return await firstValueFrom(method(input, metadata, { deadline: Date.now() + 3000 }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED) missing();
      if (code === status.INVALID_ARGUMENT) fail(status.INVALID_ARGUMENT, 'Invalid reference');
      fail(status.UNAVAILABLE, 'Logistics dependency unavailable');
    }
  }

  public driver(actor: WorkspacePrincipal, driverId: string) {
    return this.read(actor, this.drivers.resolveDriver, { driverId }, 'auth');
  }

  public order(actor: WorkspacePrincipal, key: OrderKey) {
    return this.read(actor, this.commerce.getOrder, key);
  }

  public async orders(actor: WorkspacePrincipal, keys: OrderKey[]) {
    const unique = [...new Map(keys.map((k) => [k.orderId, k])).values()];
    const result = new Map<string, CommerceOrder>();
    for (let i = 0; i < unique.length; i += 5) {
      await Promise.all(
        unique.slice(i, i + 5).map(async (key) => {
          const order = await this.order(actor, key);
          if (
            order.supplierId !== actor.tenantId ||
            order.orderId !== key.orderId ||
            order.linkId !== key.linkId
          )
            missing();
          ensure(order.state === 'CONFIRMED' || order.state === 'PARTIAL');
          result.set(order.orderId, order);
        }),
      );
    }
    return result;
  }

  public async reconcile(
    actor: WorkspacePrincipal,
    stop: TripStop,
    refs: AcceptanceKey[],
    reason?: string,
  ) {
    const pages = new Map<string, CommercePage<OrderEvent>>();
    const requests = refs.map(({ orderId, version }) => {
      ensure(stop.cargo.some((c) => c.orderId === orderId));
      return { orderId, version, page: Math.ceil(version / 100) };
    });
    for (const c of stop.cargo) c.accepted = 0;
    for (const { orderId, version, page } of requests) {
      const k = orderId + ':' + page;
      if (!pages.has(k)) {
        ensure(pages.size < 20);
        pages.set(
          k,
          await this.read(actor, this.commerce.listOrderEvents, {
            orderId,
            linkId: stop.linkId,
            page,
            limit: 100,
          }),
        );
      }
      const event = pages.get(k)!.items.find((e) => e.version === version);
      if (!event || event.action !== 'FULFILL' || !event.quantity) missing();
      const line = stop.cargo.find((c) => c.orderId === orderId && c.lineId === event.lineId);
      if (!line) missing();
      ensure(version > line.orderVersion);
      line.accepted = (line.accepted ?? 0) + event.quantity;
      ensure(line.accepted <= (line.actual ?? 0));
    }
    ensure(reason || stop.cargo.every((c) => c.accepted === c.actual));
    stop.acceptances = refs;
    stop.reconciledAt = new Date().toISOString();
  }
}
