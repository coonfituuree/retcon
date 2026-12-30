import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  HttpCode,
  ForbiddenException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthSessionClient } from '../auth-session.client';
import { HandoverDto } from '../documents/dto/handover.dto';
import { SiteKeyDto } from './dto/site-key.dto';
import { PeriodDto } from './dto/period.dto';
import { AccountDto } from './dto/account.dto';
import { WorkloadDto } from './dto/workload.dto';
import { ReportingClient } from './reporting.client';
import { stockCsv, moneyCsv } from './csv';
type HttpRequest = Request & { id: string };
const site = 'links/:linkId/sites/:siteId';

@ApiTags('reports')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('reports')
export class ReportingController {
  public constructor(
    private readonly auth: AuthSessionClient,
    private readonly client: ReportingClient,
  ) {}
  private async actor(req: HttpRequest) {
    const actor = await this.auth.authenticate(req);
    if (actor.role === 'OPERATOR')
      throw new ForbiddenException('Administrator or auditor required');
    return actor;
  }
  @Get(site + '/containers')
  public async containers(
    @Req() req: HttpRequest,
    @Param() key: SiteKeyDto,
    @Query() q: PeriodDto,
  ) {
    return this.client.containers(await this.actor(req), { ...key, ...q });
  }
  @Get(site + '/containers.csv')
  public async containersCsv(
    @Req() req: HttpRequest,
    @Param() key: SiteKeyDto,
    @Query() q: PeriodDto,
  ) {
    return stockCsv(await this.containers(req, key, q));
  }
  @Get(site + '/statement')
  public async statement(
    @Req() req: HttpRequest,
    @Param() key: SiteKeyDto,
    @Query() q: AccountDto,
  ) {
    return this.client.statement(await this.actor(req), { ...key, ...q });
  }
  @Get(site + '/statement.csv')
  public async statementCsv(
    @Req() req: HttpRequest,
    @Param() key: SiteKeyDto,
    @Query() q: AccountDto,
  ) {
    return moneyCsv(await this.statement(req, key, q));
  }
  @Get('links/:linkId/orders/:orderId/:fulfillmentVersion/audit')
  public async audit(@Req() req: HttpRequest, @Param() key: HandoverDto) {
    return this.client.handoverAudit(await this.actor(req), key);
  }
  @Post('sync/comparison')
  @HttpCode(200)
  public async comparison(@Req() req: HttpRequest, @Body() input: WorkloadDto) {
    return this.client.compareSync(await this.actor(req), input);
  }
}
