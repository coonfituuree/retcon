import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialAuth1785800000000 implements MigrationInterface {
  public async up(db: QueryRunner) {
    const tables = ['organizations', 'users', 'sessions', 'refresh_tokens'];
    let existing = 0;
    for (const table of tables) {
      if (await db.hasTable(table)) existing += 1;
    }
    if (existing === tables.length) return;
    if (existing > 0) throw new Error('Incomplete legacy Auth schema');

    await db.query(`
      CREATE TABLE "organizations" (
        "id" uuid NOT NULL,
        "name" varchar(160) NOT NULL,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id")
      )
    `);
    await db.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL,
        "tenant_id" uuid NOT NULL,
        "email" varchar(254) NOT NULL,
        "password_hash" text NOT NULL,
        "role" varchar(16) NOT NULL,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"),
        CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"),
        CONSTRAINT "FK_109638590074998bb72a2f2cf08" FOREIGN KEY ("tenant_id") REFERENCES "organizations" ("id") ON DELETE RESTRICT
      )
    `);
    await db.query('CREATE INDEX "users_tenant_idx" ON "users" ("tenant_id", "id")');
    await db.query(`
      CREATE TABLE "sessions" (
        "id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "revoked_at" timestamptz,
        "user_agent" varchar(512),
        "ip_address" varchar(64),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_3238ef96f18b355b671619111bc" PRIMARY KEY ("id"),
        CONSTRAINT "FK_085d540d9f418cfbdc7bd55bb19" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT
      )
    `);
    await db.query('CREATE INDEX "sessions_expiration_idx" ON "sessions" ("expires_at")');
    await db.query('CREATE INDEX "sessions_user_idx" ON "sessions" ("user_id")');
    await db.query(`
      CREATE TABLE "refresh_tokens" (
        "token_hash" char(64) NOT NULL,
        "session_id" uuid NOT NULL,
        "consumed_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_a7838d2ba25be1342091b6695f1" PRIMARY KEY ("token_hash"),
        CONSTRAINT "FK_3bf308fa93da3966f9e76fcfba4" FOREIGN KEY ("session_id") REFERENCES "sessions" ("id") ON DELETE CASCADE
      )
    `);
    await db.query('CREATE INDEX "refresh_tokens_session_idx" ON "refresh_tokens" ("session_id")');
  }

  public down(): Promise<void> {
    return Promise.reject(
      new Error('The baseline may contain Identity data from a pre-migration installation'),
    );
  }
}
