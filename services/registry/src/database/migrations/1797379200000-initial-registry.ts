import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialRegistry1797379200000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE registry_entries (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        kind text NOT NULL CHECK (kind IN ('counterparties','sites','products','container-types')),
        code varchar(48) NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9._-]*$'),
        name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
        partner_role text CHECK (partner_role IN ('SUPPLIER','SELLER','BOTH')),
        address varchar(320),
        counterparty_id uuid,
        unit varchar(24),
        return_policy text CHECK (return_policy IN ('RETURNABLE','NON_RETURNABLE')),
        active boolean NOT NULL DEFAULT true,
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_by uuid NOT NULL,
        updated_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (tenant_id,kind,code),
        UNIQUE (tenant_id,id),
        FOREIGN KEY (tenant_id,counterparty_id) REFERENCES registry_entries (tenant_id,id),
        CHECK ((kind='counterparties') = (partner_role IS NOT NULL)),
        CHECK ((kind='sites') = (address IS NOT NULL)),
        CHECK (kind='sites' OR counterparty_id IS NULL),
        CHECK ((kind='products') = (unit IS NOT NULL)),
        CHECK ((kind='container-types') = (return_policy IS NOT NULL))
      )
    `);
    await runner.query(
      'CREATE INDEX registry_sites_by_partner ON registry_entries (tenant_id,counterparty_id) WHERE active AND counterparty_id IS NOT NULL',
    );
  }

  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE registry_entries');
  }
}
