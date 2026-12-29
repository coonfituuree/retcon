import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { logisticsGrpc } from '@retcon/contracts';
import { readGrpcAddress } from '@retcon/platform';
import { AppModule } from './app.module';

async function start() {
  const app = await NestFactory.createMicroservice<GrpcOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: logisticsGrpc.package,
      protoPath: logisticsGrpc.protoPath,
      url: readGrpcAddress('LOGISTICS_GRPC_BIND'),
    },
  });
  app.enableShutdownHooks();
  try {
    await app.listen();
  } catch (error) {
    await app.close();
    throw error;
  }
}

void start().catch(() => {
  console.error('Logistics startup failed. Check the database and gRPC configuration.');
  process.exitCode = 1;
});
