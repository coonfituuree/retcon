import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { registryGrpc, inventoryGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  NoticeOutbox1798675200000,
  NoticeRelay,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { BillingOutbox1798502400000 } from './database/migrations/1798502400000-billing-outbox';
import { InitialCommerce1798243200000 } from './database/migrations/1798243200000-initial-commerce';
import { CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';
import { CommerceSources, REGISTRY, INVENTORY } from './commerce-sources';

function configuration() {
  let url = process.env.COMMERCE_DATABASE_URL;
  if (process.env.COMMERCE_DB_HOST) {
    const password = process.env.COMMERCE_DB_PASSWORD;
    if (!password) throw new Error('Commerce database password required');
    const db = new URL('postgresql://retcon_commerce@localhost:5432/retcon_commerce');
    db.hostname = process.env.COMMERCE_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'commerce',
    database: databaseSettings(url),
    documentsKey:
      process.env.DOCUMENTS_COMMERCE_RPC_SECRET === undefined
        ? null
        : readRpcKey('DOCUMENTS_COMMERCE_RPC_SECRET'),
    logisticsKey:
      process.env.LOGISTICS_COMMERCE_RPC_SECRET === undefined
        ? null
        : readRpcKey('LOGISTICS_COMMERCE_RPC_SECRET'),
    settlementsKey:
      process.env.SETTLEMENTS_COMMERCE_RPC_SECRET === undefined
        ? null
        : readRpcKey('SETTLEMENTS_COMMERCE_RPC_SECRET'),
    commerceKey: readRpcKey('COMMERCE_RPC_SECRET'),
    inventory: {
      key: readRpcKey('COMMERCE_INVENTORY_RPC_SECRET'),
      target: readGrpcAddress('COMMERCE_INVENTORY_GRPC_TARGET'),
    },
    directory: {
      key: readRpcKey('COMMERCE_REGISTRY_RPC_SECRET'),
      target: readGrpcAddress('COMMERCE_REGISTRY_GRPC_TARGET'),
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
        migrations: [
          InitialCommerce1798243200000,
          BillingOutbox1798502400000,
          NoticeOutbox1798675200000,
        ],
      }),
      dataSourceFactory: (options) => initializeDatabase('commerce', options),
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
      {
        name: INVENTORY,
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
    ]),
  ],
  controllers: [CommerceController],
  providers: [NoticeRelay, CommerceSources, CommerceService],
})
export class AppModule {}
