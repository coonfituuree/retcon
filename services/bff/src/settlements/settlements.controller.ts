import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthSessionClient } from '../auth-session.client';
import { SettlementsClient } from './settlements.client';
import { PostEntryDto } from './dto/post-entry.dto';
import { StatementQueryDto } from './dto/statement-query.dto';
import { SettlementScopeDto } from './dto/settlement-scope.dto';

type HttpRequest = Request & { id: string };

@ApiTags('settlements')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('settlements/links/:linkId/sites/:siteId/contracts/:contractVersion')
export class SettlementsController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly settlements: SettlementsClient,
  ) {}

  @Get('statement')
  public async statement(
    @Req() req: HttpRequest,
    @Param() key: SettlementScopeDto,
    @Query() query: StatementQueryDto,
  ) {
    return this.settlements.statement(await this.sessions.authenticate(req), { ...query, ...key });
  }

  @Post('entries')
  public async post(
    @Req() req: HttpRequest,
    @Param() key: SettlementScopeDto,
    @Body() body: PostEntryDto,
  ) {
    return this.settlements.post(await this.sessions.authenticate(req), { ...body, ...key });
  }
}
