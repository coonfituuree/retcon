import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { RpcException } from '@nestjs/microservices';
import type {
  WorkspacePrincipal,
  Handover,
  HandoverKey,
  CommerceOrder,
  OrderKey,
} from '@retcon/contracts';
import { commerceGrpc, documentsCommerceContext } from '@retcon/contracts';
type Rpc<I, O> = (q: I, meta: Metadata, opts: CallOptions) => Observable<O>;
const contexts = { commerce: documentsCommerceContext };
@Injectable()
export class DocumentsSources implements OnModuleInit {
  private commerce!: {
    getHandover: Rpc<HandoverKey, Handover>;
    getOrder: Rpc<OrderKey, CommerceOrder>;
  };
  public constructor(
    private readonly config: ConfigService,
    @Inject('commerce') private readonly commerceClient: ClientGrpc,
  ) {}
  public onModuleInit() {
    this.commerce = this.commerceClient.getService(commerceGrpc.service);
  }
  private async read<I, O>(
    actor: WorkspacePrincipal,
    service: keyof typeof contexts,
    method: Rpc<I, O>,
    input: I,
  ): Promise<O> {
    const meta = new Metadata();
    const context = contexts[service];
    meta.set(
      context.metadataKey,
      signRpcActor(actor, this.config.getOrThrow<Buffer>(service + '.key'), context),
    );
    try {
      return await firstValueFrom(method(input, meta, { deadline: Date.now() + 5000 }));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === status.NOT_FOUND || code === status.PERMISSION_DENIED)
        throw new RpcException({ code: status.NOT_FOUND, message: 'Record unavailable' });
      if (code === status.INVALID_ARGUMENT)
        throw new RpcException({ code, message: 'Invalid reference' });
      throw new RpcException({ code: status.UNAVAILABLE, message: 'Dependency unavailable' });
    }
  }
  public getHandover(actor: WorkspacePrincipal, input: HandoverKey) {
    return this.read(actor, 'commerce', this.commerce.getHandover, input);
  }
  public getOrder(actor: WorkspacePrincipal, input: OrderKey) {
    return this.read(actor, 'commerce', this.commerce.getOrder, input);
  }
}
