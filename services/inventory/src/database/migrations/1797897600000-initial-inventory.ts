import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialInventory1797897600000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`
    CREATE TABLE inventory_items (
      owner_id uuid NOT NULL,
      item_id uuid NOT NULL,
      item jsonb NOT NULL,
      PRIMARY KEY(owner_id,item_id),
      CHECK (item ?& ARRAY['id','ownerId','version','quantity','typeId','siteId','returnPolicy','holder','condition','lifecycle','outstanding','disputed']),
      CHECK ((item->>'id')::uuid=item_id AND (item->>'ownerId')::uuid=owner_id),
      CHECK ((item->>'version')::int > 0 AND (item->>'quantity')::int > 0),
      CHECK (item->>'returnPolicy' IN ('RETURNABLE','NON_RETURNABLE')),
      CHECK (item->>'returnPolicy' <> 'RETURNABLE' OR (item->>'quantity')::int = 1),
      CHECK ((item->>'holder' = 'WAREHOUSE') = (NOT (item ? 'linkId'))),
      CHECK (item->>'holder' IN ('WAREHOUSE','OUTBOUND','SELLER','RETURNING')),
      CHECK (item->>'condition' IN ('READY','UNKNOWN','QUARANTINE','DAMAGED')),
      CHECK (item->>'lifecycle' IN ('ACTIVE','LOST','WRITTEN_OFF')),
      CHECK ((item ? 'reservedLinkId') = (item ? 'reservedSiteId')),
      CHECK (NOT (item ? 'reservedLinkId') OR (item->>'holder'='WAREHOUSE' AND
        item->>'condition'='READY' AND item->>'lifecycle'='ACTIVE')),
      CHECK (NOT (item->>'disputed')::boolean OR item->>'holder'='RETURNING'),
      CHECK ((item->>'outstanding')::int = CASE WHEN item->>'returnPolicy'='RETURNABLE'
        AND item->>'holder' IN ('SELLER','RETURNING') THEN 1 ELSE 0 END)
    )
  `);
    await runner.query(
      "CREATE INDEX inventory_sites ON inventory_items(owner_id,(item->>'siteId'),(item->>'typeId'))",
    );
    await runner.query(
      "CREATE INDEX inventory_links ON inventory_items(owner_id,(item->>'linkId'),item_id)",
    );
    await runner.query(`
    CREATE TABLE inventory_movements (
      sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_tenant_id uuid NOT NULL,
      operation_id uuid NOT NULL,
      owner_id uuid NOT NULL,
      item_id uuid NOT NULL,
      version integer NOT NULL,
      link_id uuid,
      site_id uuid NOT NULL,
      command jsonb NOT NULL,
      movement jsonb NOT NULL,
      UNIQUE(actor_tenant_id,operation_id),
      UNIQUE(owner_id,item_id,version),
      FOREIGN KEY (owner_id,item_id) REFERENCES inventory_items(owner_id,item_id)
    )
  `);
    await runner.query(
      'CREATE INDEX movement_scope ON inventory_movements(owner_id,link_id,site_id,sequence DESC)',
    );
    await runner.query(
      'CREATE INDEX movement_history ON inventory_movements(owner_id,sequence DESC)',
    );
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE inventory_movements');
    await runner.query('DROP TABLE inventory_items');
  }
}
