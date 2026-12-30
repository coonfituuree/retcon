import { NotificationsClient } from './notifications/notifications.client';
import { ReportingClient } from './reporting/reporting.client';
import { DocumentsClient } from './documents/documents.client';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { AuthSessionClient } from './auth-session.client';
import { CommerceClient } from './commerce/commerce.client';
import { SettlementsClient } from './settlements/settlements.client';
import { LogisticsClient } from './logistics/logistics.client';
import { TrackingClient } from './tracking/tracking.client';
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
    private readonly commerce: CommerceClient,
    private readonly settlements: SettlementsClient,
    private readonly logistics: LogisticsClient,
    private readonly reporting: ReportingClient,
    private readonly documents: DocumentsClient,
    private readonly notifications: NotificationsClient,
    private readonly tracking: TrackingClient,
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
        this.commerce.readiness(),
        this.settlements.readiness(),
        this.logistics.readiness(),
        this.reporting.readiness(),
        this.documents.readiness(),
        this.notifications.readiness(),
        this.tracking.readiness(),
      ]);
      return { status: 'ok', service: 'bff' };
    } catch {
      throw new ServiceUnavailableException('Dependencies unavailable');
    }
  }
}
