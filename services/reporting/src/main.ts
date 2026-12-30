import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { reportingGrpc } from '@retcon/contracts';
import { readGrpcAddress } from '@retcon/platform';
import { AppModule } from './app.module';

async function start() {
  const app = await NestFactory.createMicroservice<GrpcOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: reportingGrpc.package,
      protoPath: reportingGrpc.protoPath,
      url: readGrpcAddress('REPORTING_GRPC_BIND'),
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
  console.error('Reporting startup failed. Check the gRPC configuration.');
  process.exitCode = 1;
});
