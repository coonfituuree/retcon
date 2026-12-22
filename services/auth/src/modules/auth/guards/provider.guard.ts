import { Injectable, NotFoundException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { AuthFeatures } from '../../../config/auth-features.config';

@Injectable()
export class AuthProviderGuard implements CanActivate {
  public constructor(private readonly config: ConfigService) {}

  public canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      request.params.provider !== 'google' ||
      !this.config.getOrThrow<AuthFeatures>('authFeatures').google
    ) {
      throw new NotFoundException('OAuth provider is unavailable');
    }
    return true;
  }
}
