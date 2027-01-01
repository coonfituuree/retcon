import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createTypeOrmOptions, initializeDatabase } from '@retcon/platform';
import { ConfigurationModule } from '../config/configuration.module';
import { InitialAuth1785800000000 } from './migrations/1785800000000-initial-auth';
import { AuthFeatures1785800000001 } from './migrations/1785800000001-auth-features';
import { CompanyModeration1798761600000 } from './migrations/1798761600000-company-moderation';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigurationModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...createTypeOrmOptions(config),
        migrations: [
          InitialAuth1785800000000,
          AuthFeatures1785800000001,
          CompanyModeration1798761600000,
        ],
      }),
      dataSourceFactory: (options) => initializeDatabase('auth', options),
    }),
  ],
})
export class DatabaseModule {}
