import { createParamDecorator, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ModeratorSessionsService } from './moderator-sessions.service';
import type { ModeratorSession } from './moderator-sessions.service';

type ModeratorRequest = Request & { moderator: ModeratorSession };
export const Moderator = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<ModeratorRequest>().moderator,
);

@Injectable()
export class ModeratorGuard implements CanActivate {
  public constructor(private readonly sessions: ModeratorSessionsService) {}
  public async canActivate(ctx: ExecutionContext) {
    const request = ctx.switchToHttp().getRequest<ModeratorRequest>();
    request.moderator = await this.sessions.resolve(request.get('authorization'));
    return true;
  }
}
