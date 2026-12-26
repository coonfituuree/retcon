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
import { CommerceClient } from './commerce.client';
import { ContractQueryDto } from './dto/contract-query.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderChangeDto } from './dto/order-change.dto';
import { OrderQueryDto } from './dto/order-query.dto';
import { OrderKeyDto } from './dto/order-key.dto';
import { PageDto } from './dto/page.dto';
import { PublishContractDto } from './dto/publish-contract.dto';

type HttpRequest = Request & { id: string };

@ApiTags('commerce')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('commerce/links/:linkId')
export class CommerceController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly commerce: CommerceClient,
  ) {}

  @Post('contracts')
  public async publish(
    @Req() req: HttpRequest,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() body: PublishContractDto,
  ) {
    return this.commerce.publish(await this.sessions.authenticate(req), { ...body, linkId });
  }

  @Get('contracts')
  public async contract(
    @Req() req: HttpRequest,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Query() query: ContractQueryDto,
  ) {
    return this.commerce.contract(await this.sessions.authenticate(req), { ...query, linkId });
  }

  @Post('orders')
  public async create(
    @Req() req: HttpRequest,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Body() body: CreateOrderDto,
  ) {
    return this.commerce.create(await this.sessions.authenticate(req), { ...body, linkId });
  }

  @Get('orders')
  public async orders(
    @Req() req: HttpRequest,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Query() query: OrderQueryDto,
  ) {
    return this.commerce.orders(await this.sessions.authenticate(req), { ...query, linkId });
  }

  @Get('orders/:orderId')
  public async get(@Req() req: HttpRequest, @Param() key: OrderKeyDto) {
    return this.commerce.get(await this.sessions.authenticate(req), key);
  }

  @Post('orders/:orderId/actions')
  @HttpCode(200)
  public async change(
    @Req() req: HttpRequest,
    @Param() key: OrderKeyDto,
    @Body() body: OrderChangeDto,
  ) {
    return this.commerce.change(await this.sessions.authenticate(req), { ...body, ...key });
  }

  @Get('orders/:orderId/events')
  public async events(@Req() req: HttpRequest, @Param() key: OrderKeyDto, @Query() query: PageDto) {
    return this.commerce.events(await this.sessions.authenticate(req), { ...query, ...key });
  }
}
