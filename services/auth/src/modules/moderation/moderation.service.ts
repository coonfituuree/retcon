import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { CompanyStatus } from '../organizations/company';
import type { ApplicationsQueryDto } from './dto/applications-query.dto';
import type { ReviewDto } from './dto/review.dto';
import type { ModeratorSession } from './moderator-sessions.service';

const transitions: Record<ReviewDto['action'], Partial<Record<CompanyStatus, CompanyStatus>>> = {
  CONTACT: { PENDING: 'CONTACTED' },
  APPROVE: { CONTACTED: 'ACTIVE' },
  REJECT: { PENDING: 'REJECTED', CONTACTED: 'REJECTED' },
  REOPEN: { REJECTED: 'PENDING' },
  SUSPEND: { ACTIVE: 'SUSPENDED' },
  RESTORE: { SUSPENDED: 'ACTIVE' },
};

const summary = `
  o.id AS "applicationId",o.name AS "organizationName",o.legal_form AS "legalForm",
  o.review_status AS status,o.review_version AS version,o.created_at AS "createdAt",
  a.submitted_name AS "submittedName",a.submitted_at AS "submittedAt",COALESCE(a.source,'LEGACY') AS source
`;
const eventColumns = `
  tenant_id AS "applicationId",operation_id AS "operationId",moderator_id AS "moderatorId",
  version,action,previous_status AS "previousStatus",status,channel,note,recorded_at AS "recordedAt"
`;

export interface ReviewEvent {
  applicationId: string;
  operationId: string;
  moderatorId: string;
  version: number;
  action: ReviewDto['action'];
  previousStatus: CompanyStatus;
  status: CompanyStatus;
  channel: string | null;
  note: string | null;
  recordedAt: Date;
}

@Injectable()
export class ModerationService {
  public constructor(private readonly db: DataSource) {}

  public async list(query: ApplicationsQueryDto) {
    const { page, limit, status, legalForm, search } = query;
    const [result] = await this.db.query<{ total: number; items: unknown[] }[]>(
      `
        WITH queue AS (SELECT ${summary}
        FROM organizations o LEFT JOIN company_applications a ON a.tenant_id=o.id
        WHERE ($1::text IS NULL OR o.review_status=$1)
          AND ($2::text IS NULL OR o.legal_form=$2)
          AND ($3::text IS NULL OR position(lower($3) in lower(o.name))>0
          OR position(lower($3) in lower(a.submitted_name))>0))
        SELECT (SELECT count(*)::int FROM queue) AS total,
        COALESCE(json_agg(p ORDER BY p."createdAt",p."applicationId"),'[]') AS items
        FROM (SELECT * FROM queue ORDER BY "createdAt","applicationId" LIMIT $4 OFFSET $5) p
      `,
      [status ?? null, legalForm ?? null, search ?? null, limit, (page - 1) * limit],
    );
    return { ...result, page, limit };
  }

  public async get(id: string) {
    const [application] = await this.db.query<Record<string, unknown>[]>(
      `
        SELECT ${summary},a.applicant_id AS "applicantId",a.contact_name AS "contactName",a.email,a.phone,
        u.email_confirmation_required AS "emailConfirmationRequired",u.email_verified_at AS "emailVerifiedAt",
        COALESCE((SELECT json_agg(e ORDER BY e.version) FROM
        (SELECT ${eventColumns} FROM company_reviews WHERE tenant_id=o.id) e),'[]') AS history
        FROM organizations o LEFT JOIN company_applications a ON a.tenant_id=o.id
        LEFT JOIN users u ON u.id=a.applicant_id AND u.tenant_id=o.id WHERE o.id=$1
      `,
      [id],
    );
    if (!application) throw new NotFoundException('Application not found');
    return application;
  }

  public async review(actor: ModeratorSession, id: string, input: ReviewDto): Promise<ReviewEvent> {
    const { operationId, version, action, channel, note } = input;
    if (action === 'CONTACT' && !channel) throw new BadRequestException('Contact channel required');
    if (action !== 'CONTACT' && channel)
      throw new BadRequestException('Unexpected contact channel');
    if (action !== 'APPROVE' && !note) throw new BadRequestException('Review note required');
    return this.db.transaction(async (tx) => {
      // Serialize operation IDs per moderator, including retries against different companies.
      const [session] = await tx.query<{ id: string }[]>(
        `
          SELECT m.id FROM platform_moderators m JOIN moderator_sessions s ON s.moderator_id=m.id
          WHERE m.id=$1 AND m.active AND s.token_hash=$2 AND s.expires_at>clock_timestamp()
          FOR UPDATE OF m FOR SHARE OF s
        `,
        [actor.id, actor.tokenHash],
      );
      if (!session) throw new UnauthorizedException('Moderator session expired');
      const [prior] = await tx.query<ReviewEvent[]>(
        `
          SELECT ${eventColumns} FROM company_reviews
          WHERE moderator_id=$1 AND operation_id=$2
        `,
        [actor.id, operationId],
      );
      if (prior) {
        if (
          prior.applicationId !== id.toLowerCase() ||
          prior.version !== version + 1 ||
          prior.action !== action ||
          prior.channel !== (channel ?? null) ||
          prior.note !== (note ?? null)
        )
          throw new ConflictException('Operation ID already used');
        return prior;
      }
      const [company] = await tx.query<
        { status: CompanyStatus; version: number; applicantEmail: string | null }[]
      >(
        `
          SELECT o.review_status AS status,o.review_version AS version,a.email AS "applicantEmail"
          FROM organizations o LEFT JOIN company_applications a ON a.tenant_id=o.id
          WHERE o.id=$1 FOR UPDATE OF o
        `,
        [id],
      );
      if (!company) throw new NotFoundException('Application not found');
      if (company.applicantEmail === actor.email)
        throw new ForbiddenException('Another moderator must review this application');
      if (company.version !== version)
        throw new ConflictException('Application changed, reload before reviewing');
      const status = transitions[action][company.status];
      if (!status) throw new ConflictException('Invalid review transition');
      if (action === 'APPROVE') {
        const [applicant] = await tx.query<{ id: string }[]>(
          `
            SELECT u.id FROM company_applications a JOIN users u ON u.id=a.applicant_id AND u.tenant_id=a.tenant_id
            WHERE a.tenant_id=$1 AND u.active AND (NOT u.email_confirmation_required OR u.email_verified_at IS NOT NULL)
            FOR UPDATE OF u
          `,
          [id],
        );
        if (!applicant)
          throw new ConflictException(
            'An active applicant with required email verification is needed',
          );
      }
      await tx.query(
        `
          UPDATE organizations SET review_status=$2,review_version=review_version+1,
          active=($2='ACTIVE'),updated_at=clock_timestamp() WHERE id=$1
        `,
        [id, status],
      );
      if (status === 'SUSPENDED' || status === 'REJECTED') await this.revokeAccess(tx, id);
      const [event] = await tx.query<ReviewEvent[]>(
        `
          INSERT INTO company_reviews(tenant_id,version,operation_id,moderator_id,action,previous_status,status,channel,note)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${eventColumns}
        `,
        [
          id,
          version + 1,
          operationId,
          actor.id,
          action,
          company.status,
          status,
          channel ?? null,
          note ?? null,
        ],
      );
      if (!event) throw new Error('Review not recorded');
      return event;
    });
  }

  private async revokeAccess(tx: EntityManager, id: string) {
    // Take the same user locks as session issuance before revoking every session in the tenant.
    await tx.query(
      'UPDATE users SET security_version=security_version+1,updated_at=clock_timestamp() WHERE tenant_id=$1',
      [id],
    );
    await tx.query(
      `
        UPDATE sessions s SET revoked_at=clock_timestamp() FROM users u
        WHERE s.user_id=u.id AND u.tenant_id=$1 AND s.revoked_at IS NULL
      `,
      [id],
    );
    await tx.query(
      'DELETE FROM auth_challenges c USING users u WHERE c.user_id=u.id AND u.tenant_id=$1',
      [id],
    );
  }
}
