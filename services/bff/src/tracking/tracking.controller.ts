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
  Sse,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { TrackingView } from '@retcon/contracts';
import type { Request } from 'express';
import { catchError, concat, exhaustMap, map, of, timer } from 'rxjs';
import type { Observable } from 'rxjs';
import { AuthSessionClient } from '../auth-session.client';
import { TrackingClient } from './tracking.client';
import { SessionChangeDto } from './dto/session-change.dto';
import { PositionBatchDto } from './dto/position-batch.dto';
import { ApproachKeyDto } from './dto/approach-key.dto';
import { ApproachQueryDto } from './dto/approach-query.dto';
import { HistoryQueryDto } from './dto/history-query.dto';

type HttpRequest = Request & { id: string };
const order = 'links/:linkId/orders/:orderId';

@ApiTags('tracking')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('tracking')
export class TrackingController {
  public constructor(
    private readonly auth: AuthSessionClient,
    private readonly tracking: TrackingClient,
  ) {}

  @Post('trips/:tripId/session')
  @HttpCode(200)
  public async session(
    @Req() req: HttpRequest,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: SessionChangeDto,
  ) {
    return this.tracking.changeSession(await this.auth.authenticate(req), { ...body, tripId });
  }

  @Post('trips/:tripId/positions')
  @HttpCode(200)
  public async ingest(
    @Req() req: HttpRequest,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: PositionBatchDto,
  ) {
    return this.tracking.ingestPositions(await this.auth.authenticate(req), { ...body, tripId });
  }

  @Get('trips/:tripId/positions')
  public async history(
    @Req() req: HttpRequest,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Query() query: HistoryQueryDto,
  ) {
    return this.tracking.listPositions(await this.auth.authenticate(req), { ...query, tripId });
  }

  @Get('trips/:tripId/latest')
  public async latest(@Req() req: HttpRequest, @Param('tripId', ParseUUIDPipe) tripId: string) {
    return this.tracking.getLatest(await this.auth.authenticate(req), { tripId });
  }

  @Get(order + '/latest')
  public async approach(
    @Req() req: HttpRequest,
    @Param() key: ApproachKeyDto,
    @Query() query: ApproachQueryDto,
  ) {
    return this.tracking.getApproach(await this.auth.authenticate(req), { ...key, ...query });
  }

  @Sse('trips/:tripId/stream')
  public tripStream(@Req() req: HttpRequest, @Param('tripId', ParseUUIDPipe) tripId: string) {
    return this.watch(() => this.latest(req, tripId));
  }

  @Sse(order + '/stream')
  public approachStream(
    @Req() req: HttpRequest,
    @Param() key: ApproachKeyDto,
    @Query() query: ApproachQueryDto,
  ) {
    return this.watch(() => this.approach(req, key, query));
  }

  // Authenticate before starting the stream and again on every tick. Never replay a cached location.
  private async watch(read: () => Promise<TrackingView>): Promise<Observable<MessageEvent>> {
    const first = await read();
    return concat(of(first), timer(10000, 10000).pipe(exhaustMap(() => read()))).pipe(
      map((data) => ({ type: 'position', data })),
      catchError(() => of({ type: 'closed', data: { status: 'UNAVAILABLE' } })),
    );
  }
}
