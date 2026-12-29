import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialLogistics1798588800000 implements MigrationInterface {
  public async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE logistics_vehicles(
    tenant_id uuid NOT NULL,id uuid NOT NULL,plate text NOT NULL,vehicle jsonb NOT NULL,
    PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,plate),CHECK((vehicle->>'vehicleId')::uuid=id)
  )`);
    await runner.query(`CREATE TABLE logistics_trips(
    tenant_id uuid NOT NULL,id uuid NOT NULL,vehicle_id uuid NOT NULL,driver_id uuid NOT NULL,
    starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,state text NOT NULL,trip jsonb NOT NULL,
    PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,vehicle_id) REFERENCES logistics_vehicles(tenant_id,id),
    CHECK(starts_at<ends_at AND (trip->>'tripId')::uuid=id AND trip->>'state'=state)
  )`);
    await runner.query(
      'CREATE INDEX logistics_schedule ON logistics_trips(tenant_id,starts_at DESC,id)',
    );
    await runner.query(`CREATE TABLE logistics_orders(
    tenant_id uuid NOT NULL,trip_id uuid NOT NULL,stop_id uuid NOT NULL,link_id uuid NOT NULL,
    order_id uuid NOT NULL,line_id uuid NOT NULL,reserved boolean NOT NULL,
    PRIMARY KEY(tenant_id,trip_id,line_id),FOREIGN KEY(tenant_id,trip_id) REFERENCES logistics_trips(tenant_id,id)
  )`);
    await runner.query(
      'CREATE UNIQUE INDEX logistics_line ON logistics_orders(tenant_id,line_id) WHERE reserved',
    );
    await runner.query(
      'CREATE INDEX logistics_visits ON logistics_orders(tenant_id,link_id,order_id)',
    );
    await runner.query(`CREATE TABLE logistics_acceptances(
    tenant_id uuid NOT NULL,order_id uuid NOT NULL,version int NOT NULL,trip_id uuid NOT NULL,stop_id uuid NOT NULL,
    PRIMARY KEY(tenant_id,order_id,version),FOREIGN KEY(tenant_id,trip_id) REFERENCES logistics_trips(tenant_id,id)
  )`);
    await runner.query(`CREATE TABLE logistics_commands(
    tenant_id uuid NOT NULL,operation_id uuid NOT NULL,actor_id uuid NOT NULL,kind text NOT NULL,request jsonb NOT NULL,
    result jsonb NOT NULL,trip_id uuid,version int,event jsonb,PRIMARY KEY(tenant_id,operation_id),
    UNIQUE(tenant_id,trip_id,version),FOREIGN KEY(tenant_id,trip_id) REFERENCES logistics_trips(tenant_id,id)
  )`);
  }
  public async down(runner: QueryRunner) {
    await runner.query(
      'DROP TABLE logistics_commands,logistics_acceptances,logistics_orders,logistics_trips,logistics_vehicles',
    );
  }
}
