import {
  trackingNotificationsContext,
  commerceNotificationsContext,
  documentsNotificationsContext,
} from '@retcon/contracts';
import type { NoticeEvent } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { notificationsGrpc } from '@retcon/contracts';
import type { InboxQuery, NoticeKey, NoticeSettings } from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { NotificationsService } from './notifications.service';

@Controller()
export class NotificationsController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: NotificationsService,
  ) {}
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(notificationsGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('notificationsKey'),
      notificationsGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid notifications context',
      });
    return actor;
  }
  @GrpcMethod(notificationsGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(notificationsGrpc.service, 'PublishNotice')
  public publishNotice(input: NoticeEvent, metadata: Metadata) {
    const [name, context] =
      input.kind === 'APPROACH'
        ? (['tracking', trackingNotificationsContext] as const)
        : input.kind === 'OVERDUE'
          ? (['commerce', commerceNotificationsContext] as const)
          : (['documents', documentsNotificationsContext] as const);
    const actor = verifyRpcActor(
      metadata.get(context.metadataKey),
      this.config.getOrThrow<Buffer>(name + 'Publisher'),
      context,
    );
    if (!actor)
      throw new RpcException({ code: status.UNAUTHENTICATED, message: 'Invalid notice publisher' });
    return this.service.publish(actor, input);
  }
  @GrpcMethod(notificationsGrpc.service, 'ListNotices')
  public listNotices(input: InboxQuery, metadata: Metadata) {
    return this.service.listNotices(this.actor(metadata), input);
  }
  @GrpcMethod(notificationsGrpc.service, 'MarkRead')
  public markRead(input: NoticeKey, metadata: Metadata) {
    return this.service.markRead(this.actor(metadata), input);
  }
  @GrpcMethod(notificationsGrpc.service, 'GetSettings')
  public getSettings(_input: object, metadata: Metadata) {
    return this.service.getSettings(this.actor(metadata));
  }
  @GrpcMethod(notificationsGrpc.service, 'SetSettings')
  public setSettings(input: NoticeSettings, metadata: Metadata) {
    return this.service.setSettings(this.actor(metadata), input);
  }
}
