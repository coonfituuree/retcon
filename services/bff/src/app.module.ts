import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { GrpcOptions } from '@nestjs/microservices';
import { workspaceGrpc } from '@retcon/contracts';
import { HttpThrottlingModule } from '@retcon/platform';
import { AuthSessionClient } from './auth-session.client';
import { bffConfiguration } from './configuration';
import { HealthController } from './health.controller';
import { AUTH_GRPC_CLIENT, WorkspaceClient } from './workspace.client';
import { WorkspaceController } from './workspace.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      skipProcessEnv: true,
      ignoreEnvFile: true,
      load: [bffConfiguration],
    }),
    HttpThrottlingModule,
    ClientsModule.registerAsync([
      {
        name: AUTH_GRPC_CLIENT,
        inject: [ConfigService],
        useFactory: (config: ConfigService): GrpcOptions => ({
          transport: Transport.GRPC,
          options: {
            package: workspaceGrpc.package,
            protoPath: workspaceGrpc.protoPath,
            url: config.getOrThrow<string>('workspaceRpc.target'),
          },
        }),
      },
    ]),
  ],
  controllers: [HealthController, WorkspaceController],
  providers: [AuthSessionClient, WorkspaceClient],
})
export class AppModule {}
