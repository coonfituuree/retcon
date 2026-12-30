import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { registryGrpc, inventoryGrpc, trackingGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { InitialNotifications1798675200001 } from './database/migrations/1798675200001-initial-notifications';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { NotificationsSources } from './sources';
function configuration() {
  let url = process.env.NOTIFICATIONS_DATABASE_URL;
  if (process.env.NOTIFICATIONS_DB_HOST) {
    const password = process.env.NOTIFICATIONS_DB_PASSWORD;
    if (!password) throw new Error('Notifications database password required');
    const db = new URL('postgresql://retcon_notifications@localhost:5432/retcon_notifications');
    db.hostname = process.env.NOTIFICATIONS_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'notifications',
    database: databaseSettings(url),
    notificationsKey: readRpcKey('NOTIFICATIONS_RPC_SECRET'),
    documentsPublisher: readRpcKey('DOCUMENTS_NOTIFICATIONS_RPC_SECRET'),
    commercePublisher: readRpcKey('COMMERCE_NOTIFICATIONS_RPC_SECRET'),
    trackingPublisher: readRpcKey('TRACKING_NOTIFICATIONS_RPC_SECRET'),
    registry: {
      key: readRpcKey('NOTIFICATIONS_REGISTRY_RPC_SECRET'),
      target: readGrpcAddress('NOTIFICATIONS_REGISTRY_GRPC_TARGET'),
    },
    inventory: {
      key: readRpcKey('NOTIFICATIONS_INVENTORY_RPC_SECRET'),
      target: readGrpcAddress('NOTIFICATIONS_INVENTORY_GRPC_TARGET'),
    },
    tracking: {
      key: readRpcKey('NOTIFICATIONS_TRACKING_RPC_SECRET'),
      target: readGrpcAddress('NOTIFICATIONS_TRACKING_GRPC_TARGET'),
    },
  };
}
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      load: [configuration],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...createTypeOrmOptions(config),
        migrations: [InitialNotifications1798675200001],
      }),
      dataSourceFactory: (options) => initializeDatabase('notifications', options),
    }),
    ClientsModule.registerAsync([
      {
        name: 'registry',
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: registryGrpc.package,
            protoPath: registryGrpc.protoPath,
            url: config.getOrThrow<string>('registry.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: 'inventory',
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: inventoryGrpc.package,
            protoPath: inventoryGrpc.protoPath,
            url: config.getOrThrow<string>('inventory.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: 'tracking',
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: trackingGrpc.package,
            protoPath: trackingGrpc.protoPath,
            url: config.getOrThrow<string>('tracking.target'),
            loader: { defaults: true },
          },
        }),
      },
    ]),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsSources],
})
export class AppModule {}
