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
import { notificationsGrpc } from '@retcon/contracts';
import type {
  WorkspacePrincipal,
  InboxPage,
  InboxQuery,
  NoticeAck,
  NoticeKey,
  NoticeSettings,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const NOTIFICATIONS = Symbol('Notifications gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface NotificationsRpc {
  listNotices: Unary<InboxQuery, InboxPage>;
  markRead: Unary<NoticeKey, NoticeAck>;
  getSettings: Unary<object, NoticeSettings>;
  setSettings: Unary<NoticeSettings, NoticeSettings>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class NotificationsClient implements OnModuleInit {
  private rpc!: NotificationsRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(NOTIFICATIONS) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('notificationsRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<NotificationsRpc>(notificationsGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('notificationsRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Notifications unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Notifications is not configured');
    const metadata = new Metadata();
    metadata.set(notificationsGrpc.metadataKey, signRpcActor(actor, this.key, notificationsGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.RESOURCE_EXHAUSTED:
          throw new HttpException('Request limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid notifications fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Notifications action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Notifications unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation already used');
        case status.ABORTED:
          throw new ConflictException('Version changed');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Notification unavailable');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Notifications timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Notifications dependency unavailable');
        default:
          throw new BadGatewayException('Notifications request failed');
      }
    }
  }

  public listNotices(actor: WorkspacePrincipal, input: InboxQuery) {
    return this.call(this.rpc.listNotices, actor, input);
  }
  public markRead(actor: WorkspacePrincipal, input: NoticeKey) {
    return this.call(this.rpc.markRead, actor, input);
  }
  public getSettings(actor: WorkspacePrincipal, input: object) {
    return this.call(this.rpc.getSettings, actor, input);
  }
  public setSettings(actor: WorkspacePrincipal, input: NoticeSettings) {
    return this.call(this.rpc.setSettings, actor, input);
  }
}
