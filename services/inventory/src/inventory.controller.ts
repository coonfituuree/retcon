import type { SiteKey, OperationIds } from '@retcon/contracts';
import { reportingInventoryContext } from '@retcon/contracts';
import { notificationsInventoryContext } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { commerceInventoryContext, receiptStatusContext, inventoryGrpc } from '@retcon/contracts';
import type {
  InventoryCommand,
  InventoryQuery,
  ItemKey,
  ReceiptQuery,
  OperationKey,
  SyncRequest,
  ConflictKey,
  ConflictQuery,
  ResolveRequest,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { SyncService } from './sync/sync.service';
import { InventoryService } from './inventory.service';
import { InventoryQueries } from './inventory-queries.service';

@Controller()
export class InventoryController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: InventoryService,
    private readonly queries: InventoryQueries,
    private readonly sync: SyncService,
  ) {}
  private reportingActor(metadata: Metadata) {
    const values = metadata.get(reportingInventoryContext.metadataKey);
    const key = this.config.get<Buffer>('reportingKey');
    const actor = key && verifyRpcActor(values, key, reportingInventoryContext);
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

  @GrpcMethod(inventoryGrpc.service, 'GetStockFacts')
  public getStockFacts(input: SiteKey, metadata: Metadata) {
    return this.queries.stockFacts(this.reportingActor(metadata), input);
  }
  @GrpcMethod(inventoryGrpc.service, 'GetTransferFacts')
  public getTransferFacts(input: OperationIds, metadata: Metadata) {
    return this.queries.transferFacts(this.reportingActor(metadata), input);
  }
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(inventoryGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('inventoryKey'),
      inventoryGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid inventory context',
      });
    return actor;
  }
  @GrpcMethod(inventoryGrpc.service, 'GetCommerceReceipts')
  public receipts(input: ReceiptQuery, metadata: Metadata) {
    const key = this.config.get<Buffer>('commerceKey');
    const actor =
      key &&
      verifyRpcActor(
        metadata.get(commerceInventoryContext.metadataKey),
        key,
        commerceInventoryContext,
      );
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Invalid commerce context' });
    return this.queries.receipts(actor, input);
  }

  private notificationsActor(metadata: Metadata) {
    const values = metadata.get(notificationsInventoryContext.metadataKey);
    if (!values.length) return null;
    const key = this.config.get<Buffer>('notificationsKey');
    const actor = key && verifyRpcActor(values, key, notificationsInventoryContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid notifications context',
      });
    return actor;
  }

  @GrpcMethod(inventoryGrpc.service, 'GetReceiptStatuses')
  public statuses(input: ReceiptQuery, metadata: Metadata) {
    const reader = this.notificationsActor(metadata);
    if (reader) return this.queries.statuses(reader, input, 'notifications');
    const key = this.config.get<Buffer>('settlementsKey');
    const actor =
      key &&
      verifyRpcActor(metadata.get(receiptStatusContext.metadataKey), key, receiptStatusContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid settlements context',
      });
    return this.queries.statuses(actor, input, 'settlements');
  }

  @GrpcMethod(inventoryGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(inventoryGrpc.service, 'Execute')
  public execute(command: InventoryCommand, metadata: Metadata) {
    return this.service.execute(this.actor(metadata), command);
  }

  @GrpcMethod(inventoryGrpc.service, 'SyncBatch')
  public batch(input: SyncRequest, metadata: Metadata) {
    return this.sync.batch(this.actor(metadata), input);
  }

  @GrpcMethod(inventoryGrpc.service, 'GetOperation')
  public operation(input: OperationKey, metadata: Metadata) {
    return this.sync.operation(this.actor(metadata), input.operationId);
  }

  @GrpcMethod(inventoryGrpc.service, 'ListConflicts')
  public conflicts(input: ConflictQuery, metadata: Metadata) {
    return this.sync.conflicts(this.actor(metadata), input);
  }

  @GrpcMethod(inventoryGrpc.service, 'GetConflict')
  public conflict(input: ConflictKey, metadata: Metadata) {
    return this.sync.conflict(this.actor(metadata), input.conflictId);
  }

  @GrpcMethod(inventoryGrpc.service, 'ResolveConflict')
  public resolve(input: ResolveRequest, metadata: Metadata) {
    return this.sync.resolve(this.actor(metadata), input);
  }

  @GrpcMethod(inventoryGrpc.service, 'GetItem')
  public get(input: ItemKey, metadata: Metadata) {
    return this.queries.get(this.actor(metadata), input);
  }

  @GrpcMethod(inventoryGrpc.service, 'ListItems')
  public items(input: InventoryQuery, metadata: Metadata) {
    return this.queries.items(this.actor(metadata), input);
  }

  @GrpcMethod(inventoryGrpc.service, 'ListMovements')
  public movements(input: InventoryQuery, metadata: Metadata) {
    return this.queries.movements(this.actor(metadata), input);
  }

  @GrpcMethod(inventoryGrpc.service, 'Balances')
  public balances(input: InventoryQuery, metadata: Metadata) {
    return this.queries.balances(this.actor(metadata), input);
  }
}
