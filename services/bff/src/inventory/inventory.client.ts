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
import { inventoryGrpc } from '@retcon/contracts';
import type {
  Balance,
  InventoryCommand,
  InventoryItem,
  InventoryPage,
  InventoryQuery,
  ItemKey,
  Movement,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const INVENTORY = Symbol('Inventory gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface InventoryRpc {
  execute: Unary<InventoryCommand, Movement>;
  getItem: Unary<ItemKey, InventoryItem>;
  listItems: Unary<InventoryQuery, InventoryPage<InventoryItem>>;
  listMovements: Unary<InventoryQuery, InventoryPage<Movement>>;
  balances: Unary<InventoryQuery, InventoryPage<Balance>>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class InventoryClient implements OnModuleInit {
  private rpc!: InventoryRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(INVENTORY) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('inventoryRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<InventoryRpc>(inventoryGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('inventoryRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Inventory unavailable');
  }

  private async call<I, O>(method: Unary<I, O>, actor: WorkspacePrincipal, input: I): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Inventory is not configured');
    const metadata = new Metadata();
    metadata.set(inventoryGrpc.metadataKey, signRpcActor(actor, this.key, inventoryGrpc));
    try {
      return await firstValueFrom(method(input, metadata, this.options()));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid inventory fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Inventory action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Item or directory record unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation ID already used');
        case status.ABORTED:
          throw new ConflictException('Item version has changed');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Check the item state, reservation and site');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Inventory timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Inventory dependency unavailable');
        default:
          throw new BadGatewayException('Inventory request failed');
      }
    }
  }

  public execute(actor: WorkspacePrincipal, input: InventoryCommand) {
    return this.call(this.rpc.execute, actor, input);
  }
  public get(actor: WorkspacePrincipal, input: ItemKey) {
    return this.call(this.rpc.getItem, actor, input);
  }
  public items(actor: WorkspacePrincipal, input: InventoryQuery) {
    return this.call(this.rpc.listItems, actor, input);
  }
  public movements(actor: WorkspacePrincipal, input: InventoryQuery) {
    return this.call(this.rpc.listMovements, actor, input);
  }
  public balances(actor: WorkspacePrincipal, input: InventoryQuery) {
    return this.call(this.rpc.balances, actor, input);
  }
}
