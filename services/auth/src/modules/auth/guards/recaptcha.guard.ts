import {
  applyDecorators,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthFeatures } from '../../../config/auth-features.config';

type Action = 'register' | 'login' | 'password_reset' | 'new_password' | 'email_confirmation';
const RECAPTCHA_ACTION = Symbol('recaptcha.action');

@Injectable()
export class RecaptchaGuard implements CanActivate {
  public constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  public async canActivate(context: ExecutionContext) {
    const recaptcha = this.config.getOrThrow<AuthFeatures>('authFeatures').recaptcha;
    if (!recaptcha) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = request.get('recaptcha');
    if (!token || token.length > 4096) throw new BadRequestException('reCAPTCHA response required');

    let result: { success?: boolean; hostname?: string; action?: string; score?: number };
    try {
      const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        body: new URLSearchParams({ secret: recaptcha.secret, response: token }),
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Verification server unavailable');
      result = (await response.json()) as typeof result;
    } catch {
      throw new ServiceUnavailableException('reCAPTCHA is temporarily unavailable');
    }

    const action = this.reflector.get<Action>(RECAPTCHA_ACTION, context.getHandler());
    if (
      result?.success !== true ||
      typeof result.hostname !== 'string' ||
      !recaptcha.hosts.includes(result.hostname.toLowerCase()) ||
      result.action !== action ||
      typeof result.score !== 'number' ||
      result.score < 0.5
    ) {
      throw new BadRequestException('reCAPTCHA verification failed');
    }
    return true;
  }
}

export const Recaptcha = (action: Action) =>
  applyDecorators(SetMetadata(RECAPTCHA_ACTION, action), UseGuards(RecaptchaGuard));
