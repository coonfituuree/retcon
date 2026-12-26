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
import { commerceGrpc } from '@retcon/contracts';
import type {
  PublishContract,
  ContractKey,
  CreateOrder,
  OrderChange,
  OrderKey,
  OrderQuery,
  EventQuery,
  CommercePage,
  CommerceOrder,
  OrderEvent,
  ContractSnapshot,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const COMMERCE = Symbol('Commerce gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface CommerceRpc {
  publishContract: Unary<PublishContract, ContractSnapshot>;
  getContractSnapshot: Unary<ContractKey, ContractSnapshot>;
  createOrder: Unary<CreateOrder, CommerceOrder>;
  changeOrder: Unary<OrderChange, CommerceOrder>;
  getOrder: Unary<OrderKey, CommerceOrder>;
  listOrders: Unary<OrderQuery, CommercePage<CommerceOrder>>;
  listOrderEvents: Unary<EventQuery, CommercePage<OrderEvent>>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class CommerceClient implements OnModuleInit {
  private rpc!: CommerceRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(COMMERCE) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('commerceRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<CommerceRpc>(commerceGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('commerceRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Commerce unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Commerce is not configured');
    const metadata = new Metadata();
    metadata.set(commerceGrpc.metadataKey, signRpcActor(actor, this.key, commerceGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid commerce fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Commerce action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Order, contract or reference unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation or receipt already used');
        case status.ABORTED:
          throw new ConflictException('Order or contract version has changed');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Check order state, quantities, catalog and receipts');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Commerce timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Commerce dependency unavailable');
        default:
          throw new BadGatewayException('Commerce request failed');
      }
    }
  }

  public publish(actor: WorkspacePrincipal, input: PublishContract) {
    return this.call(this.rpc.publishContract, actor, input);
  }
  public contract(actor: WorkspacePrincipal, input: ContractKey) {
    return this.call(this.rpc.getContractSnapshot, actor, input);
  }
  public create(actor: WorkspacePrincipal, input: CreateOrder) {
    return this.call(this.rpc.createOrder, actor, input);
  }
  public change(actor: WorkspacePrincipal, input: OrderChange) {
    return this.call(this.rpc.changeOrder, actor, input);
  }
  public get(actor: WorkspacePrincipal, input: OrderKey) {
    return this.call(this.rpc.getOrder, actor, input);
  }
  public orders(actor: WorkspacePrincipal, input: OrderQuery) {
    return this.call(this.rpc.listOrders, actor, input);
  }
  public events(actor: WorkspacePrincipal, input: EventQuery) {
    return this.call(this.rpc.listOrderEvents, actor, input);
  }
}
