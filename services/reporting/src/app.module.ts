import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { inventoryGrpc, settlementsGrpc, documentsGrpc } from '@retcon/contracts';
import { readRpcKey, readGrpcAddress } from '@retcon/platform';
import { ReportingController } from './reporting.controller';
import { ReportingService } from './reporting.service';
import { ReportingSources } from './sources';

function configuration() {
  return {
    reportingKey: readRpcKey('REPORTING_RPC_SECRET'),
    inventory: {
      key: readRpcKey('REPORTING_INVENTORY_RPC_SECRET'),
      target: readGrpcAddress('REPORTING_INVENTORY_GRPC_TARGET'),
    },
    settlements: {
      key: readRpcKey('REPORTING_SETTLEMENTS_RPC_SECRET'),
      target: readGrpcAddress('REPORTING_SETTLEMENTS_GRPC_TARGET'),
    },
    documents: {
      key: readRpcKey('REPORTING_DOCUMENTS_RPC_SECRET'),
      target: readGrpcAddress('REPORTING_DOCUMENTS_GRPC_TARGET'),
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
    ClientsModule.registerAsync([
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
        name: 'settlements',
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: settlementsGrpc.package,
            protoPath: settlementsGrpc.protoPath,
            url: config.getOrThrow<string>('settlements.target'),
            loader: { defaults: true },
          },
        }),
      },
      {
        name: 'documents',
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: documentsGrpc.package,
            protoPath: documentsGrpc.protoPath,
            url: config.getOrThrow<string>('documents.target'),
            loader: { defaults: true },
          },
        }),
      },
    ]),
  ],
  controllers: [ReportingController],
  providers: [ReportingService, ReportingSources],
})
export class AppModule {}
