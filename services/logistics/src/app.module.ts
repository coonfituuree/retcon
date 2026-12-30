import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { commerceGrpc, workspaceGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { InitialLogistics1798588800000 } from './database/migrations/1798588800000-initial-logistics';
import { LogisticsController } from './logistics.controller';
import { LogisticsQueries } from './logistics-queries';
import { LogisticsService } from './logistics.service';
import { LogisticsSources, COMMERCE, AUTH } from './logistics-sources';

function configuration() {
  let url = process.env.LOGISTICS_DATABASE_URL;
  if (process.env.LOGISTICS_DB_HOST) {
    const password = process.env.LOGISTICS_DB_PASSWORD;
    if (!password) throw new Error('Logistics database password required');
    const db = new URL('postgresql://retcon_logistics@localhost:5432/retcon_logistics');
    db.hostname = process.env.LOGISTICS_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'logistics',
    database: databaseSettings(url),
    trackingKey:
      process.env.TRACKING_LOGISTICS_RPC_SECRET === undefined
        ? null
        : readRpcKey('TRACKING_LOGISTICS_RPC_SECRET'),
    logisticsKey: readRpcKey('LOGISTICS_RPC_SECRET'),
    auth: {
      key: readRpcKey('LOGISTICS_AUTH_RPC_SECRET'),
      target: readGrpcAddress('LOGISTICS_AUTH_GRPC_TARGET'),
    },
    commerce: {
      key: readRpcKey('LOGISTICS_COMMERCE_RPC_SECRET'),
      target: readGrpcAddress('LOGISTICS_COMMERCE_GRPC_TARGET'),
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
        migrations: [InitialLogistics1798588800000],
      }),
      dataSourceFactory: (options) => initializeDatabase('logistics', options),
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
        name: AUTH,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: workspaceGrpc.package,
            protoPath: workspaceGrpc.protoPath,
            url: config.getOrThrow<string>('auth.target'),
            loader: { defaults: true },
          },
        }),
      },
    ]),
  ],
  controllers: [LogisticsController],
  providers: [LogisticsSources, LogisticsService, LogisticsQueries],
})
export class AppModule {}
