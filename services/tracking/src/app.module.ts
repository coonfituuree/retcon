import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { logisticsGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  NoticeOutbox1798675200000,
  NoticeRelay,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { InitialTracking1798588800001 } from './database/migrations/1798588800001-initial-tracking';
import { TrackingController } from './tracking.controller';
import { TrackingService } from './tracking.service';
import { TripAccess, LOGISTICS } from './trip-access';

function setting(name: string, fallback: number, max: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max)
    throw new Error(name + ' must be between 1 and ' + max);
  return value;
}

function configuration() {
  let url = process.env.TRACKING_DATABASE_URL;
  if (process.env.TRACKING_DB_HOST) {
    const password = process.env.TRACKING_DB_PASSWORD;
    if (!password) throw new Error('Tracking database password required');
    const db = new URL('postgresql://retcon_tracking@localhost:5432/retcon_tracking');
    db.hostname = process.env.TRACKING_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'tracking',
    database: databaseSettings(url),
    notificationsKey:
      process.env.NOTIFICATIONS_TRACKING_RPC_SECRET === undefined
        ? null
        : readRpcKey('NOTIFICATIONS_TRACKING_RPC_SECRET'),
    trackingKey: readRpcKey('TRACKING_RPC_SECRET'),
    staleSeconds: setting('TRACKING_STALE_SECONDS', 60, 3600),
    shareMinutes: setting('TRACKING_SHARE_MINUTES', 30, 180),
    retentionDays: setting('TRACKING_RETENTION_DAYS', 7, 90),
    logistics: {
      key: readRpcKey('TRACKING_LOGISTICS_RPC_SECRET'),
      target: readGrpcAddress('TRACKING_LOGISTICS_GRPC_TARGET'),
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
        migrations: [InitialTracking1798588800001, NoticeOutbox1798675200000],
      }),
      dataSourceFactory: (options) => initializeDatabase('tracking', options),
    }),
    ClientsModule.registerAsync([
      {
        name: LOGISTICS,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: logisticsGrpc.package,
            protoPath: logisticsGrpc.protoPath,
            url: config.getOrThrow<string>('logistics.target'),
            loader: { defaults: true },
          },
        }),
      },
    ]),
  ],
  controllers: [TrackingController],
  providers: [NoticeRelay, TripAccess, TrackingService],
})
export class AppModule {}
