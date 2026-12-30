import { documentsCommerceContext } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { logisticsCommerceContext, billingContext, commerceGrpc } from '@retcon/contracts';
import type {
  HandoverKey,
  PublishContract,
  BillingRequest,
  ContractKey,
  CreateOrder,
  OrderChange,
  OrderKey,
  OrderQuery,
  EventQuery,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { CommerceService } from './commerce.service';

@Controller()
export class CommerceController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: CommerceService,
  ) {}
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(commerceGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('commerceKey'),
      commerceGrpc,
    );
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Invalid commerce context' });
    return actor;
  }
  @GrpcMethod(commerceGrpc.service, 'GetBillingBatch')
  public billing(input: BillingRequest, metadata: Metadata) {
    const key = this.config.get<Buffer>('settlementsKey');
    const actor =
      key && verifyRpcActor(metadata.get(billingContext.metadataKey), key, billingContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid settlements context',
      });
    return this.service.billing(actor, input);
  }

  @GrpcMethod(commerceGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(commerceGrpc.service, 'PublishContract')
  public publish(input: PublishContract, metadata: Metadata) {
    return this.service.publish(this.actor(metadata), input);
  }

  @GrpcMethod(commerceGrpc.service, 'GetContractSnapshot')
  public contract(input: ContractKey, metadata: Metadata) {
    return this.service.contract(this.actor(metadata), input);
  }

  @GrpcMethod(commerceGrpc.service, 'CreateOrder')
  public create(input: CreateOrder, metadata: Metadata) {
    return this.service.create(this.actor(metadata), input);
  }

  @GrpcMethod(commerceGrpc.service, 'ChangeOrder')
  public change(input: OrderChange, metadata: Metadata) {
    return this.service.change(this.actor(metadata), input);
  }

  private orderReader(metadata: Metadata) {
    const values = metadata.get(logisticsCommerceContext.metadataKey);
    if (!values.length) return this.actor(metadata);
    const key = this.config.get<Buffer>('logisticsKey');
    const actor = key && verifyRpcActor(values, key, logisticsCommerceContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid logistics context',
      });
    return actor;
  }

  private documentsActor(metadata: Metadata) {
    const values = metadata.get(documentsCommerceContext.metadataKey);
    if (!values.length) return null;
    const key = this.config.get<Buffer>('documentsKey');
    const actor = key && verifyRpcActor(values, key, documentsCommerceContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid documents context',
      });
    return actor;
  }

  @GrpcMethod(commerceGrpc.service, 'GetHandover')
  public handover(input: HandoverKey, metadata: Metadata) {
    const actor = this.documentsActor(metadata);
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Documents required' });
    return this.service.handover(actor, input);
  }

  @GrpcMethod(commerceGrpc.service, 'GetOrder')
  public get(input: OrderKey, metadata: Metadata) {
    return this.service.get(this.documentsActor(metadata) ?? this.orderReader(metadata), input);
  }

  @GrpcMethod(commerceGrpc.service, 'ListOrders')
  public orders(input: OrderQuery, metadata: Metadata) {
    return this.service.orders(this.actor(metadata), input);
  }

  @GrpcMethod(commerceGrpc.service, 'ListOrderEvents')
  public events(input: EventQuery, metadata: Metadata) {
    return this.service.events(this.orderReader(metadata), input);
  }
}
