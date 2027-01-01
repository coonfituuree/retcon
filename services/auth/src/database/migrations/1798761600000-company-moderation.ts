import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CompanyModeration1798761600000 implements MigrationInterface {
  public async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE organizations
        ADD legal_form varchar(8) CHECK (legal_form IN ('ИП','ТОО','АО')),
        ADD review_status text NOT NULL DEFAULT 'PENDING',
        ADD review_version int NOT NULL DEFAULT 1 CHECK(review_version>0),
        ALTER COLUMN active SET DEFAULT false
    `);
    // Preserve the access decision for organizations created before the review workflow.
    await db.query(
      "UPDATE organizations SET review_status=CASE WHEN active THEN 'ACTIVE' ELSE 'SUSPENDED' END",
    );
    await db.query(`
      ALTER TABLE organizations
        ADD CONSTRAINT organization_review_state CHECK (review_status IN ('PENDING','CONTACTED','ACTIVE','REJECTED','SUSPENDED')
        AND active=(review_status='ACTIVE')
        AND (legal_form IS NOT NULL OR review_status IN ('ACTIVE','SUSPENDED')))
    `);
    // A later restore must not revive credentials issued before this migration.
    await db.query(`
      UPDATE users SET security_version=security_version+1 FROM organizations o
      WHERE users.tenant_id=o.id AND NOT o.active
    `);
    await db.query(`
      UPDATE sessions s SET revoked_at=now() FROM users u JOIN organizations o ON o.id=u.tenant_id
      WHERE u.id=s.user_id AND NOT o.active AND s.revoked_at IS NULL
    `);
    await db.query(`
      DELETE FROM auth_challenges c USING users u,organizations o
      WHERE c.user_id=u.id AND o.id=u.tenant_id AND NOT o.active
    `);
    await db.query(
      'CREATE INDEX organizations_review_queue ON organizations(review_status,created_at,id)',
    );
    await db.query(`
      CREATE TABLE company_applications(
        tenant_id uuid PRIMARY KEY REFERENCES organizations(id),
        applicant_id uuid NOT NULL UNIQUE REFERENCES users(id),
        submitted_name varchar(160) NOT NULL,
        contact_name varchar(160) NOT NULL,
        email varchar(254) NOT NULL,
        phone varchar(16) NOT NULL,
        source text NOT NULL CHECK(source IN ('PASSWORD','GOOGLE')),
        submitted_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.query(`
      CREATE TABLE platform_moderators(
        id uuid PRIMARY KEY,email varchar(254) NOT NULL UNIQUE,password_hash text NOT NULL,
        active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.query(`
      CREATE TABLE moderator_sessions(
        token_hash char(64) PRIMARY KEY,moderator_id uuid NOT NULL REFERENCES platform_moderators(id),
        expires_at timestamptz NOT NULL
      )
    `);
    await db.query(
      'CREATE INDEX moderator_sessions_owner ON moderator_sessions(moderator_id,expires_at)',
    );
    await db.query(`
      CREATE TABLE company_reviews(
        tenant_id uuid NOT NULL REFERENCES organizations(id),version int NOT NULL,
        operation_id uuid NOT NULL, moderator_id uuid NOT NULL REFERENCES platform_moderators(id),
        action text NOT NULL CHECK(action IN ('CONTACT','APPROVE','REJECT','REOPEN','SUSPEND','RESTORE')),
        previous_status text NOT NULL,status text NOT NULL,
        channel text CHECK(channel IN ('PHONE','EMAIL')),
        note varchar(1000),recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY(tenant_id,version), UNIQUE(moderator_id,operation_id),
        CHECK((action='CONTACT')=(channel IS NOT NULL))
      )
    `);
  }

  public async down(): Promise<void> {
    throw new Error('Company review decisions and moderator audit history must be preserved');
  }
}
