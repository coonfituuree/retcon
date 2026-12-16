import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  createTypeOrmOptions,
  databaseSettings,
  initializeDatabase,
  readRpcKey,
} from '@retcon/platform';
import { InitialRegistry1797379200000 } from './database/migrations/1797379200000-initial-registry';
import { RegistryRecord } from './database/registry-entry.entity';
import { RegistryController } from './registry.controller';
import { RegistryService } from './registry.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      load: [
        () => ({
          service: 'registry',
          database: databaseSettings(process.env.REGISTRY_DATABASE_URL),
          registryRpc: { key: readRpcKey('REGISTRY_RPC_SECRET') },
        }),
      ],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...createTypeOrmOptions(config),
        entities: [RegistryRecord],
        migrations: [InitialRegistry1797379200000],
      }),
      dataSourceFactory: (options) => initializeDatabase('registry', options),
    }),
  ],
  controllers: [RegistryController],
  providers: [RegistryService],
})
export class AppModule {}
