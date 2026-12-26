import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialCommerce1798243200000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`
    CREATE TABLE commerce_contracts(
      link_id uuid NOT NULL,
      version int NOT NULL CHECK(version>0),
      snapshot jsonb NOT NULL,
      PRIMARY KEY(link_id,version),
      CHECK ((snapshot->>'linkId')::uuid=link_id AND (snapshot->>'version')::int=version)
    )
  `);
    await runner.query(`
    CREATE TABLE commerce_orders(
      link_id uuid NOT NULL,
      order_id uuid NOT NULL,
      site_id uuid NOT NULL,
      contract_version int NOT NULL,
      created_at timestamptz NOT NULL,
      document jsonb NOT NULL,
      PRIMARY KEY(link_id,order_id),
      FOREIGN KEY(link_id,contract_version) REFERENCES commerce_contracts(link_id,version),
      CHECK ((document->>'linkId')::uuid=link_id AND (document->>'orderId')::uuid=order_id),
      CHECK ((document->>'siteId')::uuid=site_id AND (document->>'contractVersion')::int=contract_version),
      CHECK (document->>'state' IN ('REQUESTED','CONFIRMED','PARTIAL','COMPLETED','CANCELLED'))
    )
  `);
    await runner.query(
      'CREATE INDEX commerce_order_list ON commerce_orders(link_id,created_at DESC,order_id)',
    );
    await runner.query(`
    CREATE TABLE commerce_commands(
      tenant_id uuid NOT NULL,
      operation_id uuid NOT NULL,
      actor_id uuid NOT NULL,
      link_id uuid NOT NULL,
      order_id uuid,
      version int NOT NULL,
      request jsonb NOT NULL,
      result jsonb NOT NULL,
      event jsonb,
      PRIMARY KEY(tenant_id,operation_id),
      UNIQUE(link_id,order_id,version),
      FOREIGN KEY(link_id,order_id) REFERENCES commerce_orders(link_id,order_id),
      CHECK ((order_id IS NULL)=(event IS NULL))
    )
  `);
    await runner.query(`
    CREATE TABLE commerce_receipts(
      tenant_id uuid NOT NULL,
      receipt_id uuid NOT NULL,
      link_id uuid NOT NULL,
      order_id uuid NOT NULL,
      line_id uuid NOT NULL,
      version int NOT NULL,
      PRIMARY KEY(tenant_id,receipt_id),
      FOREIGN KEY(link_id,order_id,version) REFERENCES commerce_commands(link_id,order_id,version)
    )
  `);
  }
  public async down(runner: QueryRunner) {
    await runner.query(
      'DROP TABLE commerce_receipts, commerce_commands, commerce_orders, commerce_contracts',
    );
  }
}
