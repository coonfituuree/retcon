import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { AuthSessionClient } from './auth-session.client';
import { InventoryClient } from './inventory/inventory.client';
import { RegistryClient } from './registry/registry.client';
import { WorkspaceClient } from './workspace.client';

@SkipThrottle()
@Controller('health')
export class HealthController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly workspace: WorkspaceClient,
    private readonly registry: RegistryClient,
    private readonly inventory: InventoryClient,
  ) {}

  @Get('live')
  public live() {
    return { status: 'ok' };
  }

  @Get('ready')
  public async ready() {
    try {
      await Promise.all([
        this.sessions.readiness(),
        this.workspace.readiness(),
        this.registry.readiness(),
        this.inventory.readiness(),
      ]);
      return { status: 'ok', service: 'bff' };
    } catch {
      throw new ServiceUnavailableException('Dependencies unavailable');
    }
  }
}
