import type { CookieOptions, Request } from 'express';
import 'express-session';
import type { ConfigService } from '@nestjs/config';

declare module 'express-session' {
  interface SessionData {
    authSessionId?: string;
    oauthBinding?: string;
    oauthPending?: { userId: string; expiresAt: number; securityVersion: number };
  }
}

export function sessionCookieOptions(
  config: ConfigService,
): Pick<CookieOptions, 'domain' | 'httpOnly' | 'secure' | 'sameSite' | 'path'> {
  return {
    domain: config.getOrThrow<string>('session.domain') || undefined,
    httpOnly: config.getOrThrow<boolean>('session.httpOnly'),
    secure: config.getOrThrow<boolean>('session.secure'),
    sameSite: config.getOrThrow<'lax' | 'strict' | 'none'>('session.sameSite'),
    path: '/',
  };
}

export function trustedOrigin(request: Request, config: ConfigService): boolean {
  const origin = request.get('origin');
  return !!origin && config.getOrThrow<string[]>('http.origins').includes(origin);
}
