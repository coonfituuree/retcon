import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSettlements1798502400001 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE settlement_entries(
    sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id uuid NOT NULL UNIQUE,
    supplier_id uuid NOT NULL,
    link_id uuid NOT NULL,
    site_id uuid NOT NULL,
    contract_version int NOT NULL CHECK(contract_version>0),
    delivery_position bigint UNIQUE,
    actor_id uuid,
    operation_id uuid NOT NULL,
    reference text,
    request jsonb,
    entry jsonb NOT NULL,
    CHECK ((entry->>'id')::uuid=id AND (entry->>'operationId')::uuid=operation_id),
    CHECK ((delivery_position IS NOT NULL AND actor_id IS NULL AND request IS NULL AND entry->>'action'='DELIVERY')
        OR (delivery_position IS NULL AND actor_id IS NOT NULL AND request IS NOT NULL AND entry->>'action'<>'DELIVERY')),
    UNIQUE(supplier_id,reference)
  )`);
    await runner.query(`CREATE TABLE settlement_inspections(
    link_id uuid NOT NULL,site_id uuid NOT NULL,contract_version int NOT NULL,
    receipt_id uuid NOT NULL,state text NOT NULL CHECK(state IN ('READY','DAMAGED')),
    evidence_id uuid NOT NULL,PRIMARY KEY(link_id,site_id,contract_version,receipt_id)
  )`);
    await runner.query(`CREATE UNIQUE INDEX settlement_commands ON settlement_entries(supplier_id,operation_id)
    WHERE delivery_position IS NULL`);
    await runner.query(`CREATE INDEX settlement_cursor ON settlement_entries(link_id,site_id,contract_version,delivery_position DESC)
      WHERE delivery_position IS NOT NULL`);
    await runner.query(
      `CREATE INDEX settlement_history ON settlement_entries(link_id,site_id,contract_version,sequence)`,
    );
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE settlement_inspections, settlement_entries');
  }
}
