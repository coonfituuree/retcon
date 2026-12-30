import { Metadata, status } from '@grpc/grpc-js';
import type { CallOptions } from '@grpc/grpc-js';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { documentsGrpc } from '@retcon/contracts';
import type {
  WorkspacePrincipal,
  DocumentCommand,
  DocumentPage,
  DocumentPageQuery,
  EvidenceFile,
  EvidenceKey,
  HandoverDocument,
  HandoverKey,
} from '@retcon/contracts';
import { signRpcActor } from '@retcon/platform';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';

export const DOCUMENTS = Symbol('Documents gRPC');
type Unary<I, O> = (input: I, metadata: Metadata, options: CallOptions) => Observable<O>;
interface DocumentsRpc {
  changeDocument: Unary<DocumentCommand, HandoverDocument>;
  getDocument: Unary<HandoverKey, HandoverDocument>;
  listDocuments: Unary<DocumentPageQuery, DocumentPage>;
  getEvidence: Unary<EvidenceKey, EvidenceFile>;
  check: Unary<object, { ready: boolean }>;
}

@Injectable()
export class DocumentsClient implements OnModuleInit {
  private rpc!: DocumentsRpc;
  private readonly key: Buffer | null;
  public constructor(
    @Inject(DOCUMENTS) private readonly client: ClientGrpc,
    private readonly config: ConfigService,
  ) {
    this.key = config.get<Buffer>('documentsRpc.key') ?? null;
  }
  public onModuleInit() {
    this.rpc = this.client.getService<DocumentsRpc>(documentsGrpc.service);
  }
  private options() {
    return { deadline: Date.now() + this.config.getOrThrow<number>('documentsRpc.timeoutMs') };
  }
  public async readiness() {
    if (!this.key) return;
    const value = await firstValueFrom(this.rpc.check({}, new Metadata(), this.options()));
    if (!value.ready) throw new ServiceUnavailableException('Documents unavailable');
  }

  private async call<I, O>(
    method: Unary<I, O>,
    actor: WorkspacePrincipal,
    input: I,
    options: CallOptions = this.options(),
  ): Promise<O> {
    if (!this.key) throw new ServiceUnavailableException('Documents is not configured');
    const metadata = new Metadata();
    metadata.set(documentsGrpc.metadataKey, signRpcActor(actor, this.key, documentsGrpc));
    try {
      return await firstValueFrom(method(input, metadata, options));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      switch (code) {
        case status.RESOURCE_EXHAUSTED:
          throw new HttpException('Request limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        case status.INVALID_ARGUMENT:
          throw new BadRequestException('Invalid documents fields for this action');
        case status.PERMISSION_DENIED:
          throw new ForbiddenException('Documents action not permitted');
        case status.NOT_FOUND:
          throw new NotFoundException('Documents unavailable');
        case status.ALREADY_EXISTS:
          throw new ConflictException('Operation already used');
        case status.ABORTED:
          throw new ConflictException('Version changed');
        case status.FAILED_PRECONDITION:
          throw new ConflictException('Invalid document state');
        case status.DEADLINE_EXCEEDED:
          throw new GatewayTimeoutException('Documents timed out');
        case status.UNAVAILABLE:
          throw new ServiceUnavailableException('Documents dependency unavailable');
        default:
          throw new BadGatewayException('Documents request failed');
      }
    }
  }

  public changeDocument(actor: WorkspacePrincipal, input: DocumentCommand) {
    return this.call(this.rpc.changeDocument, actor, input);
  }
  public getDocument(actor: WorkspacePrincipal, input: HandoverKey) {
    return this.call(this.rpc.getDocument, actor, input);
  }
  public listDocuments(actor: WorkspacePrincipal, input: DocumentPageQuery) {
    return this.call(this.rpc.listDocuments, actor, input);
  }
  public getEvidence(actor: WorkspacePrincipal, input: EvidenceKey) {
    return this.call(this.rpc.getEvidence, actor, input);
  }
}
