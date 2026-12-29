import type { Metadata } from '@grpc/grpc-js';
import { status } from '@grpc/grpc-js';
import { Controller, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { logisticsAuthContext, workspaceGrpc } from '@retcon/contracts';
import type {
  GetWorkspaceRequest,
  PartnerOrganizations,
  Workspace,
  WorkspacePrincipal,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { isUUID } from 'class-validator';
import { OrganizationsService } from '../organizations/organizations.service';
import { UsersService } from '../users/users.service';

@Controller()
export class WorkspaceRpcController {
  private readonly logger = new Logger(WorkspaceRpcController.name);

  public constructor(
    private readonly config: ConfigService,
    private readonly users: UsersService,
    private readonly organizations: OrganizationsService,
  ) {}

  @GrpcMethod(workspaceGrpc.service, workspaceGrpc.method)
  public async getWorkspace(input: GetWorkspaceRequest, metadata: Metadata): Promise<Workspace> {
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

  @GrpcMethod(workspaceGrpc.service, 'ResolveDriver')
  public async resolveDriver(input: { driverId: string }, metadata: Metadata) {
    const key = this.config.get<Buffer>('workspaceRpc.logisticsKey');
    const actor =
      key &&
      verifyRpcActor(metadata.get(logisticsAuthContext.metadataKey), key, logisticsAuthContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid logistics context',
      });
    if (!isUUID(input.driverId))
      throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Invalid driver' });
    const id = input.driverId.toLowerCase();
    if (actor.role !== 'ADMIN' && actor.sub !== id)
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Access denied' });
    const driver = await this.users.findActiveById(id);
    if (
      !driver?.organization?.active ||
      driver.tenantId !== actor.tenantId ||
      driver.role === 'AUDITOR'
    ) {
      throw new RpcException({ code: status.NOT_FOUND, message: 'Driver unavailable' });
    }
    return { driverId: driver.id, driverName: driver.displayName ?? undefined };
  }

  @GrpcMethod(workspaceGrpc.service, 'ResolvePartner')
  public async resolvePartner(
    input: { sellerId: string },
    metadata: Metadata,
  ): Promise<PartnerOrganizations> {
    const workspace = await this.getWorkspace({}, metadata);
    if (workspace.user.role !== 'ADMIN') {
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Administrator required' });
    }
    if (!isUUID(input.sellerId) || input.sellerId.toLowerCase() === workspace.organization.id) {
      throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Invalid seller' });
    }
    const seller = await this.organizations.findActiveById(input.sellerId);
    if (!seller) throw new RpcException({ code: status.NOT_FOUND, message: 'Seller unavailable' });
    return { supplierName: workspace.organization.name, sellerName: seller.name };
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
