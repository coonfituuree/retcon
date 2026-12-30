import type { MigrationInterface, QueryRunner } from 'typeorm';
export class InitialDocuments1798675200001 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE handovers (
 id uuid PRIMARY KEY, link_id uuid NOT NULL,order_id uuid NOT NULL,fulfillment_version int NOT NULL,
 basis jsonb NOT NULL,UNIQUE(link_id,order_id,fulfillment_version),
 CHECK ((basis->>'fulfillmentVersion')::int=fulfillment_version)
)`);
    await runner.query(`CREATE TABLE document_revisions(
 document_id uuid NOT NULL REFERENCES handovers(id), version int NOT NULL CHECK(version>0),
 tenant_id uuid NOT NULL,operation_id uuid NOT NULL, actor_id uuid NOT NULL,request jsonb NOT NULL,
 revision jsonb NOT NULL,state text NOT NULL CHECK(state IN ('PENDING','DISPUTED','ACCEPTED')),
 evidence bytea CHECK(octet_length(evidence)<=184320),
 PRIMARY KEY(document_id,version), UNIQUE(tenant_id,operation_id),
 CHECK ((revision->>'version')::int=version)
)`);
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE document_revisions,handovers');
  }
}
