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
import { LogisticsClient } from './logistics.client';
import { VehicleWriteDto } from './dto/vehicle-write.dto';
import { TripPlanDto } from './dto/trip-plan.dto';
import { TripActionDto } from './dto/trip-action.dto';
import { TripQueryDto } from './dto/trip-query.dto';
import { VisitKeyDto } from './dto/visit-key.dto';
import { FleetQueryDto } from './dto/fleet-query.dto';

type HttpRequest = Request & { id: string };

@ApiTags('logistics')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('logistics')
export class LogisticsController {
  public constructor(
    private readonly sessions: AuthSessionClient,
    private readonly client: LogisticsClient,
  ) {}

  @Post('vehicles')
  public async vehicle(@Req() req: HttpRequest, @Body() input: VehicleWriteDto) {
    return this.client.saveVehicle(await this.sessions.authenticate(req), input);
  }

  @Get('vehicles')
  public async fleet(@Req() req: HttpRequest, @Query() q: FleetQueryDto) {
    return this.client.listVehicles(await this.sessions.authenticate(req), q);
  }

  @Post('trips')
  public async plan(@Req() req: HttpRequest, @Body() input: TripPlanDto) {
    return this.client.planTrip(await this.sessions.authenticate(req), input);
  }

  @Get('trips')
  public async trips(@Req() req: HttpRequest, @Query() q: TripQueryDto) {
    return this.client.listTrips(await this.sessions.authenticate(req), q);
  }

  @Get('trips/:tripId')
  public async trip(@Req() req: HttpRequest, @Param('tripId', ParseUUIDPipe) tripId: string) {
    return this.client.getTrip(await this.sessions.authenticate(req), { tripId });
  }

  @Get('trips/:tripId/events')
  public async history(@Req() req: HttpRequest, @Param('tripId', ParseUUIDPipe) tripId: string) {
    return this.client.tripHistoryLog(await this.sessions.authenticate(req), { tripId });
  }

  @Post('trips/:tripId/actions')
  @HttpCode(200)
  public async change(
    @Req() req: HttpRequest,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() input: TripActionDto,
  ) {
    return this.client.changeTrip(await this.sessions.authenticate(req), { ...input, tripId });
  }

  @Get('links/:linkId/orders/:orderId/visits')
  public async visits(
    @Req() req: HttpRequest,
    @Param() key: VisitKeyDto,
    @Query() q: FleetQueryDto,
  ) {
    return this.client.listVisits(await this.sessions.authenticate(req), { ...key, ...q });
  }
}
