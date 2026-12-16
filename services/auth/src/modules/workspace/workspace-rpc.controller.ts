import type { Metadata } from '@grpc/grpc-js';
import { status } from '@grpc/grpc-js';
import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { workspaceGrpc } from '@retcon/contracts';
import type { GetWorkspaceRequest, Workspace, WorkspacePrincipal } from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { isUUID } from 'class-validator';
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
    const actor = verifyRpcActor(
      metadata.get(workspaceGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('workspaceRpc.key'),
      workspaceGrpc,
    );
    if (actor) return actor;
    throw new RpcException({
      code: status.UNAUTHENTICATED,
      message: 'Valid workspace context required',
    });
  }
}
