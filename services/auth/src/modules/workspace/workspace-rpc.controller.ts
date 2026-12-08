import type { Metadata } from '@grpc/grpc-js';
import { status } from '@grpc/grpc-js';
import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { WorkspacePrincipal, workspaceGrpc } from '@retcon/contracts';
import type { GetWorkspaceRequest, Workspace } from '@retcon/contracts';
import { plainToInstance } from 'class-transformer';
import { isUUID, validateSync } from 'class-validator';
import jwt from 'jsonwebtoken';
import { UsersService } from '../users/users.service';

@Controller()
export class WorkspaceRpcController {
  private readonly logger = new Logger(WorkspaceRpcController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly users: UsersService,
  ) {}

  @GrpcMethod(workspaceGrpc.service, workspaceGrpc.method)
  async getWorkspace(input: GetWorkspaceRequest, metadata: Metadata): Promise<Workspace> {
    const actor = this.verifyCaller(metadata);
    this.logger.debug({ message: 'Workspace read', requestId: actor.requestId });
    const requestedOrganization = input.organizationId;
    if (requestedOrganization !== undefined) {
      if (!isUUID(requestedOrganization)) {
        throw new RpcException({
          code: status.INVALID_ARGUMENT,
          message: 'Invalid organization ID',
        });
      }
      if (requestedOrganization.toLowerCase() !== actor.tenantId) {
        throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Access denied' });
      }
    }

    const user = await this.users.findActiveById(actor.sub);
    if (
      !user?.organization?.active ||
      user.tenantId !== actor.tenantId ||
      user.role !== actor.role
    ) {
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Access denied' });
    }

    return {
      user: { id: user.id, role: user.role },
      organization: { id: user.organization.id, name: user.organization.name },
    };
  }

  private verifyCaller(metadata: Metadata): WorkspacePrincipal {
    const values = metadata.get(workspaceGrpc.metadataKey);
    const token = values[0];
    if (values.length === 1 && typeof token === 'string' && token.length <= 2048) {
      try {
        const jwtPayload = jwt.verify(token, this.config.getOrThrow<Buffer>('workspaceRpc.key'), {
          algorithms: ['HS256'],
          issuer: workspaceGrpc.issuer,
          audience: workspaceGrpc.audience,
          maxAge: workspaceGrpc.contextTtlSeconds,
        });
        if (typeof jwtPayload !== 'string' && Number.isInteger(jwtPayload.exp)) {
          const actor = plainToInstance(WorkspacePrincipal, jwtPayload);
          if (!validateSync(actor).length) return actor;
        }
      } catch {
        // Return the same status for malformed, expired and incorrectly signed context.
      }
    }
    throw new RpcException({
      code: status.UNAUTHENTICATED,
      message: 'Valid workspace context required',
    });
  }
}
