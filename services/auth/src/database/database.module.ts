import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createTypeOrmOptions } from '@retcon/platform';
import { DataSource, MigrationExecutor } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';
import { ConfigurationModule } from '../config/configuration.module';
import { InitialAuth1785800000000 } from './migrations/1785800000000-initial-auth';
import { AuthFeatures1785800000001 } from './migrations/1785800000001-auth-features';

async function initializeDatabase(options?: DataSourceOptions) {
  if (!options) throw new Error('Missing TypeORM settings');
  const dataSource = await new DataSource(options).initialize();
  const runner = dataSource.createQueryRunner();
  try {
    await runner.startTransaction();
    await runner.query("SELECT pg_advisory_xact_lock(hashtext('retcon-auth-schema'))");
    const migrations = new MigrationExecutor(dataSource, runner);
    migrations.transaction = 'all';
    await migrations.executePendingMigrations();
    await runner.commitTransaction();
  } catch (error) {
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    } finally {
      await runner.release();
      await dataSource.destroy();
    }
    throw error;
  }
  await runner.release();
  return dataSource;
}

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigurationModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...createTypeOrmOptions(config),
        migrations: [InitialAuth1785800000000, AuthFeatures1785800000001],
      }),
      dataSourceFactory: initializeDatabase,
    }),
  ],
})
export class DatabaseModule {}
