import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { inventoryGrpc, registryGrpc, workspaceGrpc } from '@retcon/contracts';
import { HttpThrottlingModule } from '@retcon/platform';
import { AuthSessionClient } from './auth-session.client';
import { bffConfiguration } from './configuration';
import { HealthController } from './health.controller';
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
    SyncController,
  ],
  providers: [AuthSessionClient, WorkspaceClient, RegistryClient, InventoryClient],
})
export class AppModule {}
