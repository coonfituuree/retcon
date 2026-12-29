import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BillingOutbox1798502400000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE commerce_billing_outbox(
    position bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    link_id uuid NOT NULL, site_id uuid NOT NULL, contract_version int NOT NULL,
    tenant_id uuid NOT NULL, operation_id uuid NOT NULL,
    UNIQUE(tenant_id,operation_id),
    FOREIGN KEY(tenant_id,operation_id) REFERENCES commerce_commands(tenant_id,operation_id),
    FOREIGN KEY(link_id,contract_version) REFERENCES commerce_contracts(link_id,version)
  )`);
    await runner.query(
      'CREATE INDEX billing_scope ON commerce_billing_outbox(link_id,site_id,contract_version,position)',
    );
    // Keep the immutable command as the payload, including the prices in effect at delivery.
    await runner.query(`INSERT INTO commerce_billing_outbox(link_id,site_id,contract_version,tenant_id,operation_id)
    SELECT link_id,(result->>'siteId')::uuid,(result->>'contractVersion')::int,tenant_id,operation_id
    FROM commerce_commands c WHERE event->>'action'='FULFILL' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(c.result->'lines') line
      WHERE line->>'lineId'=c.event->>'lineId' AND line->>'direction'='DELIVERY')
    ORDER BY event->>'at',operation_id`);
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE commerce_billing_outbox');
  }
}
