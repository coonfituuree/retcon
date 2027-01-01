import type { Organization } from '../../modules/organizations/entities/organization.entity';

export const publicOrganization = (organization: Organization) => ({
  id: organization.id,
  name: organization.name,
  legalForm: organization.legalForm,
  status: organization.reviewStatus,
  active: organization.active,
  createdAt: organization.createdAt,
  updatedAt: organization.updatedAt,
});
