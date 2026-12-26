import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InventorySync1797984000000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`
     CREATE TABLE inventory_operations (
       tenant_id uuid NOT NULL,
       operation_id uuid NOT NULL,
       actor_id uuid NOT NULL,
       device_id uuid,
       observed_at timestamptz,
       received_at timestamptz NOT NULL,
       command jsonb NOT NULL,
       outcome jsonb NOT NULL,
       conflict_id uuid,
       actual jsonb,
       PRIMARY KEY (tenant_id,operation_id),
       UNIQUE (tenant_id,conflict_id),
       CHECK ((device_id IS NULL) = (observed_at IS NULL)),
       CHECK (outcome->>'status' IN ('APPLIED','CONFLICT','REJECTED')),
       CHECK ((conflict_id IS NOT NULL) = (outcome->>'status'='CONFLICT')),
       CHECK ((actual IS NOT NULL) = (conflict_id IS NOT NULL)),
       CHECK ((command->>'operationId')::uuid=operation_id)
     )
   `);
    await runner.query(`
     INSERT INTO inventory_operations(tenant_id,operation_id,actor_id,received_at,command,outcome)
     SELECT actor_tenant_id,operation_id,(movement->>'actorId')::uuid,
       (movement->>'occurredAt')::timestamptz,command,
       jsonb_build_object('operationId',operation_id,'status','APPLIED',
         'resultingVersion',version,'recordedAt',movement->>'occurredAt')
     FROM inventory_movements
   `);
    await runner.query(`CREATE INDEX inventory_review_queue
     ON inventory_operations(tenant_id,received_at DESC,conflict_id) WHERE conflict_id IS NOT NULL`);
    await runner.query(`
     CREATE TABLE inventory_resolutions (
       tenant_id uuid NOT NULL,
       conflict_id uuid NOT NULL,
       decision jsonb NOT NULL,
       applied_operation_id uuid,
       PRIMARY KEY (tenant_id,conflict_id),
       FOREIGN KEY (tenant_id,conflict_id) REFERENCES inventory_operations(tenant_id,conflict_id),
       FOREIGN KEY (tenant_id,applied_operation_id) REFERENCES inventory_movements(actor_tenant_id,operation_id),
       CHECK (decision->>'decision' IN ('DISMISS','REAPPLY')),
       CHECK ((applied_operation_id IS NOT NULL) = (decision->>'decision'='REAPPLY')),
       CHECK (length(btrim(decision->>'reason'))>0)
     )
   `);
  }
  public async down(runner: QueryRunner) {
    await runner.query('DROP TABLE inventory_resolutions');
    await runner.query('DROP TABLE inventory_operations');
  }
}
