export const roles = {
  ADMIN: "Администратор",
  OPERATOR: "Оператор",
  AUDITOR: "Аудитор",
};

export type User = {
  id: string;
  tenantId: string;
  displayName: string | null;
  email: string;
  role: keyof typeof roles;
  active: boolean;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
};
