import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PrincipalDto } from '@retcon/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { Principal, Role } from '@retcon/contracts';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { trustedOrigin } from './session';

export const Public = () => SetMetadata('retcon.public', true);
export const Roles = (...roles: Role[]) => SetMetadata('retcon.roles', roles);
export const Actor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal =>
    context.switchToHttp().getRequest<Request & { actor: Principal }>().actor,
);

export abstract class PrincipalResolver {
  public abstract resolve(sessionId: string): Promise<Principal | null>;
}

@Injectable()
export class AccessGuard implements CanActivate {
  public constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    private readonly principals: PrincipalResolver,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('retcon.public', targets)) return true;

    const request = context.switchToHttp().getRequest<Request & { actor: Principal }>();
    const authorization = request.get('authorization');
    const claims = authorization === undefined ? undefined : this.verifyBearer(authorization);
    const sessionId = claims?.sid ?? request.session?.authSessionId;
    if (!sessionId) throw new UnauthorizedException('Authentication required');
    if (
      !claims &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      !trustedOrigin(request, this.config)
    ) {
      throw new ForbiddenException('Untrusted request origin');
    }

    const actor = await this.principals.resolve(sessionId);
    if (!actor || (claims && (claims.sub !== actor.sub || claims.tenantId !== actor.tenantId))) {
      throw new UnauthorizedException('Session is no longer active');
    }
    request.actor = actor;
    return true;
  }

  private verifyBearer(authorization: string): Principal {
    const token = /^Bearer ([^\s]+)$/i.exec(authorization)?.[1];
    if (!token) throw new UnauthorizedException('Invalid bearer authorization');

    try {
      const actor = plainToInstance(
        PrincipalDto,
        jwt.verify(token, this.config.getOrThrow<string>('jwt.publicKey'), {
          algorithms: ['RS256'],
          issuer: this.config.getOrThrow<string>('jwt.issuer'),
          audience: this.config.getOrThrow<string>('jwt.audience'),
          clockTolerance: this.config.getOrThrow<number>('jwt.clockToleranceSeconds'),
          maxAge: `${this.config.getOrThrow<number>('jwt.accessTokenTtlSeconds')}s`,
        }),
      );
      if (validateSync(actor).length) throw new Error('Invalid token claims');
      return actor;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  public constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<Role[]>('retcon.roles', targets);
    if (!roles) return true;
    const { actor } = context.switchToHttp().getRequest<Request & { actor?: Principal }>();
    if (!actor || !roles.includes(actor.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
