import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { commerceGrpc, inventoryGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { InitialSettlements1798502400001 } from './database/migrations/1798502400001-initial-settlements';
import { SettlementsController } from './settlements.controller';
import { SettlementsService } from './settlements.service';
import { SettlementsSources, COMMERCE, INVENTORY } from './settlements-sources';

function configuration() {
  let url = process.env.SETTLEMENTS_DATABASE_URL;
  if (process.env.SETTLEMENTS_DB_HOST) {
    const password = process.env.SETTLEMENTS_DB_PASSWORD;
    if (!password) throw new Error('Settlements database password required');
    const db = new URL('postgresql://retcon_settlements@localhost:5432/retcon_settlements');
    db.hostname = process.env.SETTLEMENTS_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'settlements',
    database: databaseSettings(url),
    reportingKey:
      process.env.REPORTING_SETTLEMENTS_RPC_SECRET === undefined
        ? null
        : readRpcKey('REPORTING_SETTLEMENTS_RPC_SECRET'),
    settlementsKey: readRpcKey('SETTLEMENTS_RPC_SECRET'),
    inventory: {
      key: readRpcKey('SETTLEMENTS_INVENTORY_RPC_SECRET'),
      target: readGrpcAddress('SETTLEMENTS_INVENTORY_GRPC_TARGET'),
    },
    commerce: {
      key: readRpcKey('SETTLEMENTS_COMMERCE_RPC_SECRET'),
      target: readGrpcAddress('SETTLEMENTS_COMMERCE_GRPC_TARGET'),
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
        migrations: [InitialSettlements1798502400001],
      }),
      dataSourceFactory: (options) => initializeDatabase('settlements', options),
    }),
    ClientsModule.registerAsync([
      {
        name: COMMERCE,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: commerceGrpc.package,
            protoPath: commerceGrpc.protoPath,
            url: config.getOrThrow<string>('commerce.target'),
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
  controllers: [SettlementsController],
  providers: [SettlementsSources, SettlementsService],
})
export class AppModule {}
