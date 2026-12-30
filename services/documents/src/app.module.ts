import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { commerceGrpc } from '@retcon/contracts';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  NoticeOutbox1798675200000,
  NoticeRelay,
  readGrpcAddress,
  readRpcKey,
} from '@retcon/platform';
import { InitialDocuments1798675200001 } from './database/migrations/1798675200001-initial-documents';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { DocumentsSources } from './sources';

function configuration() {
  let url = process.env.DOCUMENTS_DATABASE_URL;
  if (process.env.DOCUMENTS_DB_HOST) {
    const password = process.env.DOCUMENTS_DB_PASSWORD;
    if (!password) throw new Error('Documents database password required');
    const db = new URL('postgresql://retcon_documents@localhost:5432/retcon_documents');
    db.hostname = process.env.DOCUMENTS_DB_HOST;
    db.password = password;
    url = db.href;
  }
  return {
    service: 'documents',
    database: databaseSettings(url),
    reportingKey:
      process.env.REPORTING_DOCUMENTS_RPC_SECRET === undefined
        ? null
        : readRpcKey('REPORTING_DOCUMENTS_RPC_SECRET'),
    documentsKey: readRpcKey('DOCUMENTS_RPC_SECRET'),
    commerce: {
      key: readRpcKey('DOCUMENTS_COMMERCE_RPC_SECRET'),
      target: readGrpcAddress('DOCUMENTS_COMMERCE_GRPC_TARGET'),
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
        migrations: [InitialDocuments1798675200001, NoticeOutbox1798675200000],
      }),
      dataSourceFactory: (options) => initializeDatabase('documents', options),
    }),
    ClientsModule.registerAsync([
      {
        name: 'commerce',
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
    ]),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentsSources, NoticeRelay],
})
export class AppModule {}
