import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PartnerLinks1797465600000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE partner_links (
        id uuid PRIMARY KEY,
        supplier_id uuid NOT NULL,
        seller_id uuid NOT NULL CHECK (seller_id <> supplier_id),
        supplier_name varchar(160) NOT NULL,
        seller_name varchar(160) NOT NULL,
        counterparty_id uuid NOT NULL,
        state text NOT NULL CHECK (state IN ('PENDING','ACTIVE','DECLINED','REVOKED','EXPIRED')),
        invited_at timestamptz NOT NULL DEFAULT now(),
        invited_by uuid NOT NULL,
        expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
        accepted_at timestamptz,
        accepted_by uuid,
        closed_at timestamptz,
        closed_by uuid,
        closed_by_organization uuid,
        UNIQUE (supplier_id,id),
        FOREIGN KEY (supplier_id,counterparty_id) REFERENCES registry_entries(tenant_id,id),
        CHECK ((accepted_at IS NULL) = (accepted_by IS NULL)),
        CHECK (accepted_at IS NULL OR state IN ('ACTIVE','REVOKED')),
        CHECK (state <> 'ACTIVE' OR accepted_at IS NOT NULL),
        CHECK ((state IN ('DECLINED','REVOKED','EXPIRED')) = (closed_at IS NOT NULL)),
        CHECK ((state IN ('DECLINED','REVOKED')) = (closed_by IS NOT NULL)),
        CHECK ((closed_by IS NULL) = (closed_by_organization IS NULL)),
        CHECK (closed_by_organization IN (supplier_id,seller_id))
      )
    `);
    await runner.query(`CREATE UNIQUE INDEX partner_links_open_pair ON partner_links(supplier_id,seller_id)
       WHERE state IN ('PENDING','ACTIVE')`);
    await runner.query(`CREATE UNIQUE INDEX partner_links_open_record ON partner_links(supplier_id,counterparty_id)
       WHERE state IN ('PENDING','ACTIVE')`);
    for (const side of ['supplier', 'seller']) {
      await runner.query(
        `CREATE INDEX partner_links_${side}_list ON partner_links(${side}_id,state,invited_at DESC,id)`,
      );
    }
    await runner.query(`
      CREATE TABLE partner_link_sites (
        link_id uuid NOT NULL,
        supplier_id uuid NOT NULL,
        site_id uuid NOT NULL,
        PRIMARY KEY (link_id,site_id),
        FOREIGN KEY (supplier_id,link_id) REFERENCES partner_links(supplier_id,id),
        FOREIGN KEY (supplier_id,site_id) REFERENCES registry_entries(tenant_id,id)
      )
    `);
    await runner.query(
      'CREATE INDEX partner_link_sites_by_site ON partner_link_sites(site_id,link_id)',
    );
  }

  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE partner_link_sites');
    await runner.query('DROP TABLE partner_links');
  }
}
