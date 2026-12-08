export const ROLES = ['ADMIN', 'OPERATOR', 'AUDITOR'] as const;
export type Role = (typeof ROLES)[number];
