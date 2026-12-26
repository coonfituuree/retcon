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
import { ConflictQueryDto } from './dto/conflict-query.dto';
import { ResolveConflictDto } from './dto/resolve-conflict.dto';
import { SyncRequestDto } from './dto/sync-request.dto';
import { InventoryClient } from './inventory.client';

type HttpRequest = Request & { id: string };

@ApiTags('inventory sync')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('inventory')
export class SyncController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly inventory: InventoryClient,
  ) {}

  @Post('sync')
  @HttpCode(200)
  public async batch(@Req() request: HttpRequest, @Body() body: SyncRequestDto) {
    return this.inventory.syncBatch(await this.sessions.authenticate(request), body);
  }

  @Get('operations/:id')
  public async operation(@Req() request: HttpRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.operation(await this.sessions.authenticate(request), id);
  }

  @Get('conflicts')
  public async conflicts(@Req() request: HttpRequest, @Query() query: ConflictQueryDto) {
    return this.inventory.conflicts(await this.sessions.authenticate(request), query);
  }

  @Get('conflicts/:id')
  public async conflict(@Req() request: HttpRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.conflict(await this.sessions.authenticate(request), id);
  }

  @Post('conflicts/:id/resolve')
  @HttpCode(200)
  public async resolve(
    @Req() request: HttpRequest,
    @Param('id', ParseUUIDPipe) conflictId: string,
    @Body() body: ResolveConflictDto,
  ) {
    return this.inventory.resolve(await this.sessions.authenticate(request), {
      ...body,
      conflictId,
    });
  }
}
