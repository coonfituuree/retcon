import { randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sessionCookieOptions, trustedOrigin } from '@retcon/platform';
import type { Request, Response } from 'express';
import { SessionsService } from './sessions.service';

@Injectable()
export class BrowserSessionService {
  public constructor(
    private readonly config: ConfigService,
    private readonly sessions: SessionsService,
  ) {}

  public assertOrigin(request: Request) {
    if (!trustedOrigin(request, this.config))
      throw new ForbiddenException('Untrusted request origin');
  }

  public async establish(request: Request, sessionId: string) {
    try {
      await new Promise<void>((resolve, reject) =>
        request.session.regenerate((error: unknown) => (error ? reject(error) : resolve())),
      );
      request.session.authSessionId = sessionId;
      await this.save(request);
    } catch {
      if (request.session) delete request.session.authSessionId;
      await this.sessions.revoke(sessionId);
      throw new ServiceUnavailableException('Could not establish browser session');
    }
  }

  public async oauthBinding(request: Request) {
    if (!request.session.oauthBinding) {
      request.session.oauthBinding = randomBytes(24).toString('base64url');
      await this.save(request);
    }
    return request.session.oauthBinding;
  }

  public async save(request: Request) {
    await new Promise<void>((resolve, reject) =>
      request.session.save((error: unknown) => (error ? reject(error) : resolve())),
    ).catch(() => {
      throw new ServiceUnavailableException('Could not save browser session');
    });
  }

  public async clear(request: Request, response: Response) {
    if (request.session) {
      await new Promise<void>((resolve, reject) =>
        request.session.destroy((error: unknown) => {
          if (error) {
            reject(new ServiceUnavailableException('Could not delete browser session'));
          } else {
            resolve();
          }
        }),
      );
    }
    response.clearCookie(
      this.config.getOrThrow<string>('session.name'),
      sessionCookieOptions(this.config),
    );
  }
}
