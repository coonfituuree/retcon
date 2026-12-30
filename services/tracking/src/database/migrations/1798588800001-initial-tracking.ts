import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialTracking1798588800001 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE tracking_sessions(
   id uuid PRIMARY KEY,tenant_id uuid NOT NULL,trip_id uuid NOT NULL,driver_id uuid NOT NULL,
   device_id uuid NOT NULL,started_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
   closed boolean NOT NULL DEFAULT false,info jsonb NOT NULL,last_upload timestamptz,
   CHECK ((info->>'sessionId')::uuid=id AND expires_at>started_at)
  )`);
    await runner.query(
      'CREATE UNIQUE INDEX tracking_active ON tracking_sessions(tenant_id,trip_id) WHERE NOT closed',
    );
    await runner.query(
      'CREATE INDEX tracking_history ON tracking_sessions(tenant_id,trip_id,driver_id)',
    );
    await runner.query('CREATE INDEX tracking_expiry ON tracking_sessions(expires_at)');
    await runner.query(`CREATE TABLE tracking_controls(
   tenant_id uuid NOT NULL,operation_id uuid NOT NULL,driver_id uuid NOT NULL,
   session_id uuid NOT NULL REFERENCES tracking_sessions(id) ON DELETE CASCADE,
   request jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(tenant_id,operation_id)
  )`);
    await runner.query('CREATE INDEX tracking_control_session ON tracking_controls(session_id)');
    await runner.query(`CREATE TABLE tracking_positions(
   session_id uuid NOT NULL REFERENCES tracking_sessions(id) ON DELETE CASCADE,
   stop_id uuid,sequence int NOT NULL CHECK(sequence>0),observed_at timestamptz NOT NULL,received_at timestamptz NOT NULL,
   quality text NOT NULL CHECK(quality IN ('VALID','LATE','JUMP','INACCURATE')),point jsonb NOT NULL,
   PRIMARY KEY(session_id,sequence),
   CHECK ((point->>'latitude')::float8 BETWEEN -90 AND 90 AND (point->>'longitude')::float8 BETWEEN -180 AND 180)
  )`);
    await runner.query(
      "CREATE INDEX tracking_latest ON tracking_positions(session_id,observed_at DESC) WHERE quality='VALID'",
    );
    await runner.query('CREATE INDEX tracking_retention ON tracking_positions(received_at)');
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE tracking_controls,tracking_positions,tracking_sessions');
  }
}
