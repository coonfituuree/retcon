import { DataSource, MigrationExecutor } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';

export async function initializeDatabase(
  service:
    | 'auth'
    | 'registry'
    | 'inventory'
    | 'commerce'
    | 'settlements'
    | 'logistics'
    | 'tracking'
    | 'documents'
    | 'notifications',
  options?: DataSourceOptions,
) {
  if (!options) throw new Error('Missing TypeORM settings');
  const dataSource = await new DataSource(options).initialize();
  const runner = dataSource.createQueryRunner();
  try {
    await runner.startTransaction();
    await runner.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      'retcon-' + service + '-schema',
    ]);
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
