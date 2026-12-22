import {
  BadGatewayException,
  ForbiddenException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WorkspacePrincipal } from '@retcon/contracts';
import { trustedOrigin } from '@retcon/platform';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { Request } from 'express';

@Injectable()
export class AuthSessionClient {
  public constructor(private readonly config: ConfigService) {}

  public async authenticate(request: Request & { id: string }): Promise<WorkspacePrincipal> {
    const sessionName = this.config.getOrThrow<string>('session.name');
    const authorization = request.get('authorization');
    const cookie = request
      .get('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${sessionName}=`));

    const headers: Record<string, string> = { 'X-Request-ID': request.id };
    if (request.ip) headers['X-Forwarded-For'] = request.ip;
    if (authorization !== undefined) {
      headers.Authorization = authorization;
    } else if (cookie) {
      if (
        !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
        !trustedOrigin(request, this.config)
      ) {
        throw new ForbiddenException('Untrusted request origin');
      }
      headers.Cookie = cookie;
    } else {
      throw new UnauthorizedException('Authentication required');
    }

    const response = await this.get('/api/v1/auth/me', headers);
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 401) throw new UnauthorizedException('Authentication required');
      if (response.status === 403) throw new ForbiddenException('Access denied');
      throw new BadGatewayException('Auth session check failed');
    }

    const profile: unknown = await response.json().catch((error: unknown) => {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new GatewayTimeoutException('Auth session check timed out');
      }
      throw new BadGatewayException('Invalid response from Auth');
    });
    if (!profile || typeof profile !== 'object')
      throw new BadGatewayException('Invalid response from Auth');

    const { id, tenantId, role } = profile as { id?: unknown; tenantId?: unknown; role?: unknown };
    const principal = plainToInstance(WorkspacePrincipal, {
      sub: id,
      tenantId,
      role,
      requestId: request.id,
    });
    if (validateSync(principal).length) throw new BadGatewayException('Invalid identity from Auth');
    return principal;
  }

  public async readiness() {
    const response = await this.get('/api/v1/health/ready');
    await response.body?.cancel().catch(() => undefined);
    if (!response.ok) throw new ServiceUnavailableException('Auth is not ready');
  }

  private async get(path: string, headers?: Record<string, string>) {
    const url = new URL(path, this.config.getOrThrow<string>('authHttp.origin'));
    try {
      return await fetch(url, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.getOrThrow<number>('authHttp.timeoutMs')),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new GatewayTimeoutException('Auth HTTP request timed out');
      }
      throw new ServiceUnavailableException('Auth HTTP service unavailable');
    }
  }
}
