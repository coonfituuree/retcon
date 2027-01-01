import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '@retcon/platform';
import { CredentialsDto } from '../../shared/dto/credentials.dto';
import { Recaptcha } from '../auth/guards/recaptcha.guard';
import { ApplicationsQueryDto } from './dto/applications-query.dto';
import { ReviewDto } from './dto/review.dto';
import { ModerationService } from './moderation.service';
import type { ReviewEvent } from './moderation.service';
import { ModeratorSessionsService } from './moderator-sessions.service';
import type { ModeratorSession } from './moderator-sessions.service';
import { Moderator, ModeratorGuard } from './moderator.guard';

@ApiTags('moderation')
@Controller('auth/moderation')
export class ModeratorLoginController {
  public constructor(private readonly sessions: ModeratorSessionsService) {}
  @Public()
  @Post('login')
  @HttpCode(200)
  @Recaptcha('login')
  @Throttle({ default: { limit: 5 } })
  public login(@Body() input: CredentialsDto) {
    return this.sessions.login(input);
  }
}

// Bypass the tenant guard. Only the independent platform session grants access here.
@Public()
@UseGuards(ModeratorGuard)
@ApiBearerAuth()
@ApiTags('moderation')
@Controller('auth/moderation')
export class ModerationController {
  public constructor(
    private readonly moderation: ModerationService,
    private readonly sessions: ModeratorSessionsService,
  ) {}

  @Get('applications')
  public list(@Query() query: ApplicationsQueryDto) {
    return this.moderation.list(query);
  }

  @Get('applications/:id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.moderation.get(id);
  }

  @Post('applications/:id/reviews')
  @HttpCode(200)
  public review(
    @Moderator() actor: ModeratorSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReviewDto,
  ): Promise<ReviewEvent> {
    return this.moderation.review(actor, id, input);
  }

  @Post('logout')
  @HttpCode(204)
  public logout(@Moderator() actor: ModeratorSession) {
    return this.sessions.logout(actor);
  }
}
