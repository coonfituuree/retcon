import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { inventoryGrpc } from '@retcon/contracts';
import { readGrpcAddress } from '@retcon/platform';
import { AppModule } from './app.module';

async function start() {
  const app = await NestFactory.createMicroservice<GrpcOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: inventoryGrpc.package,
      protoPath: inventoryGrpc.protoPath,
      url: readGrpcAddress('INVENTORY_GRPC_BIND'),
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
  console.error('Inventory startup failed. Check the database and gRPC configuration.');
  process.exitCode = 1;
});
