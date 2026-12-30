import 'reflect-metadata';
import { Allow, IsIn, IsUUID } from 'class-validator';

import { ROLES } from './roles';
import type { Role } from './roles';

export * from './roles';
export * from './workspace';
export * from './registry';
export * from './partner-links';
export * from './inventory';
export * from './sync';
export * from './commerce';
export * from './settlements';
export * from './logistics';
export * from './tracking';
export * from './documents';
export * from './notifications';
export * from './reporting';
export class PrincipalDto {
  @IsUUID() sub!: string;
  @IsUUID() tenantId!: string;
  @IsIn(ROLES) role!: Role;
  @IsUUID() sid!: string;
  @Allow() iat?: number;
  @Allow() exp?: number;
  @Allow() iss?: string;
  @Allow() aud?: string;
}
export type Principal = PrincipalDto;
