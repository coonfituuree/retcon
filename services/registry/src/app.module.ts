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
import { PartnerLinks1797465600000 } from './database/migrations/1797465600000-partner-links';
import { PartnerLinkRecord } from './database/partner-link.entity';
import { PartnerLinkSite } from './database/partner-link-site.entity';
import { RegistryRecord } from './database/registry-entry.entity';
import { PartnerLinksService } from './partner-links/partner-links.service';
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
          registryRpc: {
            key: readRpcKey('REGISTRY_RPC_SECRET'),
            notificationsKey:
              process.env.NOTIFICATIONS_REGISTRY_RPC_SECRET === undefined
                ? null
                : readRpcKey('NOTIFICATIONS_REGISTRY_RPC_SECRET'),
            commerceKey:
              process.env.COMMERCE_REGISTRY_RPC_SECRET === undefined
                ? null
                : readRpcKey('COMMERCE_REGISTRY_RPC_SECRET'),
            inventoryKey:
              process.env.INVENTORY_REGISTRY_RPC_SECRET === undefined
                ? null
                : readRpcKey('INVENTORY_REGISTRY_RPC_SECRET'),
          },
        }),
      ],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...createTypeOrmOptions(config),
        entities: [RegistryRecord, PartnerLinkRecord, PartnerLinkSite],
        migrations: [InitialRegistry1797379200000, PartnerLinks1797465600000],
      }),
      dataSourceFactory: (options) => initializeDatabase('registry', options),
    }),
  ],
  controllers: [RegistryController],
  providers: [RegistryService, PartnerLinksService],
})
export class AppModule {}
