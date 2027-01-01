export const legalForms = ['ИП', 'ТОО', 'АО'] as const;
export type LegalForm = (typeof legalForms)[number];
export const companyStatuses = ['PENDING', 'CONTACTED', 'ACTIVE', 'REJECTED', 'SUSPENDED'] as const;
export type CompanyStatus = (typeof companyStatuses)[number];
export function underReview(status: CompanyStatus) {
  return status === 'PENDING' || status === 'CONTACTED';
}
