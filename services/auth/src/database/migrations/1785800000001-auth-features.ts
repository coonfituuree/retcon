import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AuthFeatures1785800000001 implements MigrationInterface {
  public async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE "users"
        ADD "display_name" varchar(160),
        ADD "picture" text,
        ADD "email_verified_at" timestamptz,
        ADD "email_confirmation_required" boolean NOT NULL DEFAULT false,
        ADD "two_factor_enabled" boolean NOT NULL DEFAULT false,
        ADD "security_version" integer NOT NULL DEFAULT 0,
        ALTER COLUMN "password_hash" DROP NOT NULL
    `);
    await db.query(`
      CREATE TABLE "auth_challenges" (
        "user_id" uuid NOT NULL,
        "type" varchar(24) NOT NULL,
        "token_hash" char(64) NOT NULL,
        "email" varchar(254) NOT NULL,
        "issued_at" timestamptz NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "attempts" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_9b8950f3c265456bbe8d2e3c461" PRIMARY KEY ("user_id", "type"),
        CONSTRAINT "FK_ce2bfa62e2ffd702457bc39b7eb" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await db.query(
      'CREATE INDEX "auth_challenges_lookup_idx" ON "auth_challenges" ("type", "token_hash")',
    );
    await db.query(`
      CREATE TABLE "oauth_accounts" (
        "provider" varchar(16) NOT NULL,
        "subject" varchar(255) NOT NULL,
        "user_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_6bc2ffc788e31c4bc21f35997cb" PRIMARY KEY ("provider", "subject"),
        CONSTRAINT "FK_22a05e92f51a983475f9281d3b0" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await db.query(
      'CREATE UNIQUE INDEX "oauth_accounts_user_provider_idx" ON "oauth_accounts" ("user_id", "provider")',
    );
  }

  public async down(db: QueryRunner) {
    await db.query(`
      ALTER TABLE "users"
        ALTER COLUMN "password_hash" SET NOT NULL,
        DROP COLUMN "display_name",
        DROP COLUMN "picture",
        DROP COLUMN "email_verified_at",
        DROP COLUMN "email_confirmation_required",
        DROP COLUMN "two_factor_enabled",
        DROP COLUMN "security_version"
    `);
    await db.query('DROP TABLE "oauth_accounts"');
    await db.query('DROP TABLE "auth_challenges"');
  }
}
