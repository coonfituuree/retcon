import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthSessionClient } from '../auth-session.client';
import { DocumentsClient } from './documents.client';
import { OrderDto } from './dto/order.dto';
import { HandoverDto } from './dto/handover.dto';
import { ChangeDocumentDto } from './dto/change-document.dto';
import { EvidenceDto } from './dto/evidence.dto';
import { DocumentPageDto } from './dto/document-page.dto';
import { printHandover } from './print-handover';

type HttpRequest = Request & { id: string };
const entry = ':fulfillmentVersion';

@ApiTags('documents')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('documents/links/:linkId/orders/:orderId')
export class DocumentsController {
  public constructor(
    private readonly auth: AuthSessionClient,
    private readonly documents: DocumentsClient,
  ) {}
  @Get()
  public async list(
    @Req() req: HttpRequest,
    @Param() key: OrderDto,
    @Query() page: DocumentPageDto,
  ) {
    return this.documents.listDocuments(await this.auth.authenticate(req), { ...key, ...page });
  }
  @Post(entry)
  @HttpCode(200)
  public async change(
    @Req() req: HttpRequest,
    @Param() key: HandoverDto,
    @Body() body: ChangeDocumentDto,
  ) {
    return this.documents.changeDocument(await this.auth.authenticate(req), { ...body, ...key });
  }
  @Get(entry)
  public async get(@Req() req: HttpRequest, @Param() key: HandoverDto) {
    return this.documents.getDocument(await this.auth.authenticate(req), key);
  }
  @Get(entry + '/print')
  public async print(@Req() req: HttpRequest, @Param() key: HandoverDto) {
    const doc = await this.get(req, key);
    return new StreamableFile(Buffer.from(printHandover(doc)), {
      type: 'text/html; charset=utf-8',
      disposition: 'attachment; filename="handover-' + doc.documentId + '.html"',
    });
  }
  @Get(entry + '/revisions/:version/evidence')
  public async evidence(@Req() req: HttpRequest, @Param() key: EvidenceDto) {
    const file = await this.documents.getEvidence(await this.auth.authenticate(req), key);
    const ext = file.info.mediaType === 'image/png' ? 'png' : 'jpg';
    return new StreamableFile(file.data, {
      type: 'application/octet-stream',
      disposition: 'attachment; filename="evidence-' + file.info.sha256 + '.' + ext + '"',
    });
  }
}
