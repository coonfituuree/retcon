import { NOTIFICATIONS, NotificationsClient } from './notifications/notifications.client';
import { NotificationsController } from './notifications/notifications.controller';
import { REPORTING, ReportingClient } from './reporting/reporting.client';
import { DOCUMENTS, DocumentsClient } from './documents/documents.client';
import { ReportingController } from './reporting/reporting.controller';
import { DocumentsController } from './documents/documents.controller';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import {
  settlementsGrpc,
  logisticsGrpc,
  trackingGrpc,
  notificationsGrpc,
  reportingGrpc,
  documentsGrpc,
  commerceGrpc,
  inventoryGrpc,
  registryGrpc,
  workspaceGrpc,
} from '@retcon/contracts';
import { HttpThrottlingModule } from '@retcon/platform';
import { AuthSessionClient } from './auth-session.client';
import { bffConfiguration } from './configuration';
import { HealthController } from './health.controller';
import { COMMERCE, CommerceClient } from './commerce/commerce.client';
import { SETTLEMENTS, SettlementsClient } from './settlements/settlements.client';
import { LOGISTICS, LogisticsClient } from './logistics/logistics.client';
import { TRACKING, TrackingClient } from './tracking/tracking.client';
import { CommerceController } from './commerce/commerce.controller';
import { SettlementsController } from './settlements/settlements.controller';
import { LogisticsController } from './logistics/logistics.controller';
import { TrackingController } from './tracking/tracking.controller';
import { INVENTORY, InventoryClient } from './inventory/inventory.client';
import { SyncController } from './inventory/sync.controller';
import { InventoryController } from './inventory/inventory.controller';
import { AUTH_GRPC_CLIENT, WorkspaceClient } from './workspace.client';
import { REGISTRY_GRPC_CLIENT, RegistryClient } from './registry/registry.client';
import { PartnerLinksController } from './partner-links/partner-links.controller';
import { RegistryController } from './registry/registry.controller';
import { WorkspaceController } from './workspace.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      skipProcessEnv: true,
      ignoreEnvFile: true,
      load: [bffConfiguration],
    }),
    HttpThrottlingModule,
    ClientsModule.registerAsync([
      {
        name: REGISTRY_GRPC_CLIENT,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: registryGrpc.package,
            protoPath: registryGrpc.protoPath,
            url: config.getOrThrow<string>('registryRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: INVENTORY,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: inventoryGrpc.package,
            protoPath: inventoryGrpc.protoPath,
            url: config.getOrThrow<string>('inventoryRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: COMMERCE,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: commerceGrpc.package,
            protoPath: commerceGrpc.protoPath,
            url: config.getOrThrow<string>('commerceRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: SETTLEMENTS,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: settlementsGrpc.package,
            protoPath: settlementsGrpc.protoPath,
            url: config.getOrThrow<string>('settlementsRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: LOGISTICS,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: logisticsGrpc.package,
            protoPath: logisticsGrpc.protoPath,
            url: config.getOrThrow<string>('logisticsRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: REPORTING,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: reportingGrpc.package,
            protoPath: reportingGrpc.protoPath,
            url: config.getOrThrow<string>('reportingRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: DOCUMENTS,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: documentsGrpc.package,
            protoPath: documentsGrpc.protoPath,
            url: config.getOrThrow<string>('documentsRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: NOTIFICATIONS,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: notificationsGrpc.package,
            protoPath: notificationsGrpc.protoPath,
            url: config.getOrThrow<string>('notificationsRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: TRACKING,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: trackingGrpc.package,
            protoPath: trackingGrpc.protoPath,
            url: config.getOrThrow<string>('trackingRpc.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: AUTH_GRPC_CLIENT,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: workspaceGrpc.package,
            protoPath: workspaceGrpc.protoPath,
            url: config.getOrThrow<string>('workspaceRpc.target'),
          },
        }),
      },
    ]),
  ],
  controllers: [
    HealthController,
    WorkspaceController,
    RegistryController,
    PartnerLinksController,
    InventoryController,
    CommerceController,
    SettlementsController,
    LogisticsController,
    TrackingController,
    NotificationsController,
    ReportingController,
    DocumentsController,
    SyncController,
  ],
  providers: [
    AuthSessionClient,
    WorkspaceClient,
    RegistryClient,
    InventoryClient,
    CommerceClient,
    SettlementsClient,
    LogisticsClient,
    TrackingClient,
    NotificationsClient,
    ReportingClient,
    DocumentsClient,
  ],
})
export class AppModule {}
