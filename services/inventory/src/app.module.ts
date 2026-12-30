import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { registryGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { InitialInventory1797897600000 } from './database/migrations/1797897600000-initial-inventory';
import { InventorySync1797984000000 } from './database/migrations/1797984000000-inventory-sync';
import { SyncService } from './sync/sync.service';
import { InventoryController } from './inventory.controller';
import { InventoryQueries } from './inventory-queries.service';
import { InventoryService } from './inventory.service';
import { DirectoryClient, REGISTRY } from './directory.client';

function configuration() {
  let url = process.env.INVENTORY_DATABASE_URL;
  if (process.env.INVENTORY_DB_HOST) {
    const password = process.env.INVENTORY_DB_PASSWORD;
    if (!password) throw new Error('Inventory database password required');
    const db = new URL('postgresql://retcon_inventory@localhost:5432/retcon_inventory');
    db.hostname = process.env.INVENTORY_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'inventory',
    database: databaseSettings(url),
    notificationsKey:
      process.env.NOTIFICATIONS_INVENTORY_RPC_SECRET === undefined
        ? null
        : readRpcKey('NOTIFICATIONS_INVENTORY_RPC_SECRET'),
    settlementsKey:
      process.env.SETTLEMENTS_INVENTORY_RPC_SECRET === undefined
        ? null
        : readRpcKey('SETTLEMENTS_INVENTORY_RPC_SECRET'),
    commerceKey:
      process.env.COMMERCE_INVENTORY_RPC_SECRET === undefined
        ? null
        : readRpcKey('COMMERCE_INVENTORY_RPC_SECRET'),
    reportingKey:
      process.env.REPORTING_INVENTORY_RPC_SECRET === undefined
        ? null
        : readRpcKey('REPORTING_INVENTORY_RPC_SECRET'),
    inventoryKey: readRpcKey('INVENTORY_RPC_SECRET'),
    directory: {
      key: readRpcKey('INVENTORY_REGISTRY_RPC_SECRET'),
      target: readGrpcAddress('INVENTORY_REGISTRY_GRPC_TARGET'),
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
        migrations: [InitialInventory1797897600000, InventorySync1797984000000],
      }),
      dataSourceFactory: (options) => initializeDatabase('inventory', options),
    }),
    ClientsModule.registerAsync([
      {
        name: REGISTRY,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: registryGrpc.package,
            protoPath: registryGrpc.protoPath,
            url: config.getOrThrow<string>('directory.target'),
            loader: { defaults: true },
          },
        }),
      },
    ]),
  ],
  controllers: [InventoryController],
  providers: [DirectoryClient, InventoryService, InventoryQueries, SyncService],
})
export class AppModule {}
