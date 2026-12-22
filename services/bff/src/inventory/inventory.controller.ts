import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import QRCode from 'qrcode';
import { AuthSessionClient } from '../auth-session.client';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { ItemScopeDto } from './dto/item-scope.dto';
import { MovementDto } from './dto/movement.dto';
import { InventoryClient } from './inventory.client';

type HttpRequest = Request & { id: string };

@ApiTags('inventory')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly sessions: AuthSessionClient,
    private readonly inventory: InventoryClient,
  ) {}

  @Post('movements')
  async execute(@Req() request: HttpRequest, @Body() input: MovementDto) {
    return this.inventory.execute(await this.sessions.authenticate(request), input);
  }
  @Get('movements')
  async history(@Req() request: HttpRequest, @Query() q: InventoryQueryDto) {
    return this.inventory.movements(await this.sessions.authenticate(request), q);
  }
  @Get('balances')
  async balances(@Req() request: HttpRequest, @Query() q: InventoryQueryDto) {
    return this.inventory.balances(await this.sessions.authenticate(request), q);
  }
  @Get('items')
  async items(@Req() request: HttpRequest, @Query() q: InventoryQueryDto) {
    return this.inventory.items(await this.sessions.authenticate(request), q);
  }
  @Get('items/:id')
  async get(
    @Req() request: HttpRequest,
    @Param('id', ParseUUIDPipe) itemId: string,
    @Query() q: ItemScopeDto,
  ) {
    return this.inventory.get(await this.sessions.authenticate(request), {
      itemId,
      linkId: q.linkId,
    });
  }
  @Get('items/:id/qr')
  @Header('Content-Type', 'image/svg+xml')
  async qr(
    @Req() request: HttpRequest,
    @Param('id', ParseUUIDPipe) itemId: string,
    @Query() q: ItemScopeDto,
  ) {
    const item = await this.get(request, itemId, q);
    return QRCode.toString(item.id, { type: 'svg', errorCorrectionLevel: 'M' });
  }
}
