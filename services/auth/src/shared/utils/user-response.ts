import type { User } from '../../modules/users/entities/user.entity';

export const publicUser = (user: User) => ({
  id: user.id,
  tenantId: user.tenantId,
  email: user.email,
  role: user.role,
  active: user.active,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});
