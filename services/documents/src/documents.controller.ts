import { reportingDocumentsContext } from '@retcon/contracts';
import { status } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { documentsGrpc } from '@retcon/contracts';
import type {
  HandoverDocument,
  DocumentCommand,
  DocumentPageQuery,
  EvidenceKey,
  HandoverKey,
} from '@retcon/contracts';
import { verifyRpcActor } from '@retcon/platform';
import { DocumentsService } from './documents.service';

function present(doc: HandoverDocument, tenantId: string): HandoverDocument {
  return {
    ...doc,
    revisions: doc.revisions.map((r) =>
      r.organizationId === tenantId ? r : { ...r, authorId: undefined },
    ),
  };
}

@Controller()
export class DocumentsController {
  public constructor(
    private readonly config: ConfigService,
    private readonly service: DocumentsService,
  ) {}
  private reportingActor(metadata: Metadata) {
    const values = metadata.get(reportingDocumentsContext.metadataKey);
    const key = this.config.get<Buffer>('reportingKey');
    const actor = key && verifyRpcActor(values, key, reportingDocumentsContext);
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid reporting context',
      });
    if (actor.role === 'OPERATOR')
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'Administrator or auditor required',
      });
    return actor;
  }
  private actor(metadata: Metadata) {
    const actor = verifyRpcActor(
      metadata.get(documentsGrpc.metadataKey),
      this.config.getOrThrow<Buffer>('documentsKey'),
      documentsGrpc,
    );
    if (!actor)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid documents context',
      });
    return actor;
  }
  @GrpcMethod(documentsGrpc.service, 'Check')
  public check() {
    return this.service.check();
  }

  @GrpcMethod(documentsGrpc.service, 'ChangeDocument')
  public async changeDocument(input: DocumentCommand, metadata: Metadata) {
    const actor = this.actor(metadata);
    return present(await this.service.changeDocument(actor, input), actor.tenantId);
  }
  @GrpcMethod(documentsGrpc.service, 'GetDocument')
  public async getDocument(input: HandoverKey, metadata: Metadata) {
    const actor = metadata.get(reportingDocumentsContext.metadataKey).length
      ? this.reportingActor(metadata)
      : this.actor(metadata);
    return present(await this.service.getDocument(actor, input), actor.tenantId);
  }
  @GrpcMethod(documentsGrpc.service, 'ListDocuments')
  public listDocuments(input: DocumentPageQuery, metadata: Metadata) {
    return this.service.listDocuments(this.actor(metadata), input);
  }
  @GrpcMethod(documentsGrpc.service, 'GetEvidence')
  public getEvidence(input: EvidenceKey, metadata: Metadata) {
    return this.service.getEvidence(this.actor(metadata), input);
  }
}
