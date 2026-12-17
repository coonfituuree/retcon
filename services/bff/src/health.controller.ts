import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { AuthSessionClient } from './auth-session.client';
import { RegistryClient } from './registry/registry.client';
import { WorkspaceClient } from './workspace.client';

@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly sessions: AuthSessionClient,
    private readonly workspace: WorkspaceClient,
    private readonly registry: RegistryClient,
  ) {}

  @Get('live')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready() {
    try {
      await Promise.all([
        this.sessions.readiness(),
        this.workspace.readiness(),
        this.registry.readiness(),
      ]);
      return { status: 'ok', service: 'bff' };
    } catch {
      throw new ServiceUnavailableException('Dependencies unavailable');
    }
  }
}
