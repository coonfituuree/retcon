import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { inventoryGrpc } from '@retcon/contracts';
import type { InventoryCommand, InventoryQuery, ItemKey } from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { InventoryService } from './inventory.service';
import { InventoryQueries } from './inventory-queries.service';

@Controller()
export class InventoryController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: InventoryService,
    private readonly queries: InventoryQueries,
  ) {}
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
  @GrpcMethod(inventoryGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(inventoryGrpc.service, 'Execute')
  public execute(command: InventoryCommand, metadata: Metadata) {
    return this.service.execute(this.actor(metadata), command);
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
