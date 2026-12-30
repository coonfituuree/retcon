import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthSessionClient } from '../auth-session.client';
import { NotificationsClient } from './notifications.client';
import { SettingsDto } from './dto/settings.dto';
import { InboxDto } from './dto/inbox.dto';
type HttpRequest = Request & { id: string };
@ApiTags('notifications')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('notifications')
export class NotificationsController {
  public constructor(
    private readonly auth: AuthSessionClient,
    private readonly notices: NotificationsClient,
  ) {}
  @Get('links/:linkId')
  public async inbox(
    @Req() req: HttpRequest,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Query() query: InboxDto,
  ) {
    return this.notices.listNotices(await this.auth.authenticate(req), { ...query, linkId });
  }
  @Put('links/:linkId/:id/read')
  public async read(
    @Req() req: HttpRequest,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notices.markRead(await this.auth.authenticate(req), { linkId, id });
  }
  @Get('settings')
  public async settings(@Req() req: HttpRequest) {
    return this.notices.getSettings(await this.auth.authenticate(req), {});
  }
  @Put('settings')
  public async update(@Req() req: HttpRequest, @Body() body: SettingsDto) {
    return this.notices.setSettings(await this.auth.authenticate(req), body);
  }
}
