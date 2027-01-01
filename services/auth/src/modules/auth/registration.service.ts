import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { OrganizationsService } from '../organizations/organizations.service';
import { UsersService } from '../users/users.service';
import type { CreateUserRecordInput } from '../users/users.service';
import type { CompanyDto } from './dto/company.dto';

type Applicant = Pick<
  CreateUserRecordInput,
  'email' | 'passwordHash' | 'picture' | 'emailVerifiedAt' | 'emailConfirmationRequired'
>;

@Injectable()
export class RegistrationService {
  public constructor(
    private readonly config: ConfigService,
    private readonly organizations: OrganizationsService,
    private readonly users: UsersService,
  ) {}

  public requireOpen() {
    if (!this.config.getOrThrow<boolean>('auth.registrationEnabled'))
      throw new ForbiddenException('Registration disabled');
  }

  public async submit(tx: EntityManager, company: CompanyDto, identity: Applicant) {
    this.requireOpen();
    const organization = await this.organizations.createOrganization(
      company.organizationName,
      company.legalForm,
      tx,
    );
    const user = await this.users.createUserRecord(
      { ...identity, tenantId: organization.id, role: 'ADMIN', displayName: company.name },
      tx,
    );
    await tx.query(
      `
        INSERT INTO company_applications(tenant_id,applicant_id,submitted_name,contact_name,email,phone,source)
        VALUES($1,$2,$3,$4,$5,$6,$7)
      `,
      [
        organization.id,
        user.id,
        organization.name,
        company.name,
        user.email,
        company.phone,
        identity.passwordHash === null ? 'GOOGLE' : 'PASSWORD',
      ],
    );
    return user;
  }
}
