import type { MigrationInterface, QueryRunner } from 'typeorm';
export class InitialNotifications1798675200001 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE notices (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, link_id uuid NOT NULL, site_id uuid NOT NULL,
 kind text NOT NULL, available_at timestamptz NOT NULL, expires_at timestamptz,
 event jsonb NOT NULL, dedup text UNIQUE NOT NULL)`);
    await runner.query(
      'CREATE INDEX notices_feed ON notices(tenant_id,link_id,available_at DESC,id DESC)',
    );
    await runner.query(`CREATE TABLE notice_reads (
 notice_id uuid NOT NULL REFERENCES notices(id) ON DELETE CASCADE,user_id uuid NOT NULL,
 read_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(notice_id,user_id))`);
    await runner.query(`CREATE TABLE notice_settings (
 tenant_id uuid NOT NULL,user_id uuid NOT NULL,muted text[] NOT NULL,PRIMARY KEY(tenant_id,user_id))`);
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE notice_reads,notice_settings,notices');
  }
}
