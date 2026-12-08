import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { Transport } from '@nestjs/microservices';
import type { MicroserviceOptions } from '@nestjs/microservices';
import { workspaceGrpc } from '@retcon/contracts';
import { bootstrap } from '@retcon/platform';
import { AppModule } from './app.module';
import { SERVICE_NAME } from './shared/constants/service.constants';

void bootstrap(AppModule, SERVICE_NAME, (app) => {
  const workspace = app.get(ConfigService).getOrThrow<{ bind: string } | null>('workspaceRpc');
  if (!workspace) return;

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: workspaceGrpc.package,
      protoPath: workspaceGrpc.protoPath,
      url: workspace.bind,
    },
  });
}).catch(() => {
  console.error('auth startup failed; check configuration and dependencies');
  process.exitCode = 1;
});
