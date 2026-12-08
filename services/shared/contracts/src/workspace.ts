import { join } from 'node:path';
import { IsIn, IsUUID } from 'class-validator';
import { ROLES } from './roles';
import type { Role } from './roles';

export const workspaceGrpc = {
  package: 'retcon.identity.v1',
  service: 'WorkspaceService',
  method: 'GetWorkspace',
  protoPath: join(__dirname, '../proto/identity/v1/workspace.proto'),
  metadataKey: 'retcon-workspace-context',
  issuer: 'retcon-bff',
  audience: 'retcon-auth.workspace.v1',
  contextTtlSeconds: 15,
} as const;

export class WorkspacePrincipal {
  @IsUUID('all')
  sub!: string;

  @IsUUID('all')
  tenantId!: string;

  @IsIn(ROLES)
  role!: Role;

  @IsUUID()
  requestId!: string;
}

export interface GetWorkspaceRequest {
  organizationId?: string;
}

export interface Workspace {
  user: { id: string; role: Role };
  organization: { id: string; name: string };
}
