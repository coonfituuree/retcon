import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthSessionClient } from '../auth-session.client';
import { RegistryClient } from '../registry/registry.client';
import { WorkspaceClient } from '../workspace.client';
import { InvitePartnerDto } from './dto/invite-partner.dto';
import { LinkActionDto } from './dto/link-action.dto';
import { ListPartnerLinksDto } from './dto/list-partner-links.dto';

type HttpRequest = Request & { id: string };

@ApiTags('partner-links')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('partner-links')
export class PartnerLinksController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly workspace: WorkspaceClient,
    private readonly registry: RegistryClient,
  ) {}

  @Post()
  public async invite(@Req() request: HttpRequest, @Body() input: InvitePartnerDto) {
    const actor = await this.sessions.authenticate(request);
    const organizations = await this.workspace.resolvePartner(actor, input.sellerId);
    return this.registry.invitePartner(actor, { ...input, ...organizations });
  }

  @Get()
  public async list(@Req() request: HttpRequest, @Query() query: ListPartnerLinksDto) {
    const actor = await this.sessions.authenticate(request);
    return this.registry.listPartnerLinks(actor, query);
  }

  @Get(':id')
  public async get(@Req() request: HttpRequest, @Param('id', ParseUUIDPipe) id: string) {
    const actor = await this.sessions.authenticate(request);
    return this.registry.getPartnerLink(actor, { id });
  }

  @Get(':id/sites/:siteId')
  public async getSite(
    @Req() request: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('siteId', ParseUUIDPipe) siteId: string,
  ) {
    const actor = await this.sessions.authenticate(request);
    return this.registry.getPartnerLink(actor, { id, siteId });
  }

  @Post(':id/:action')
  @HttpCode(200)
  public async decide(@Req() request: HttpRequest, @Param() input: LinkActionDto) {
    const actor = await this.sessions.authenticate(request);
    return this.registry.changePartnerLink(actor, input);
  }
}
