import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Principal } from '@retcon/contracts';
import { Actor, Public } from '@retcon/platform';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { BrowserSessionService } from './browser-session.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { Recaptcha } from './guards/recaptcha.guard';
import { requestSessionMeta } from './request-session-meta';
import { SessionsService } from './sessions.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  public constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly browser: BrowserSessionService,
  ) {}

  @Public()
  @Post('register')
  @Recaptcha('register')
  @Throttle({ default: { limit: 5 } })
  public async register(@Body() body: RegisterDto, @Req() request: Request) {
    if (request.get('origin') !== undefined) this.browser.assertOrigin(request);
    const result = await this.auth.register(body, requestSessionMeta(request));
    if ('sessionId' in result) await this.browser.establish(request, result.sessionId);
    return result.response;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Recaptcha('login')
  @Throttle({ default: { limit: 10 } })
  public async login(@Body() body: LoginDto, @Req() request: Request) {
    if (request.get('origin') !== undefined) this.browser.assertOrigin(request);
    const result = await this.auth.login(body, requestSessionMeta(request));
    if ('sessionId' in result) await this.browser.establish(request, result.sessionId);
    return result.response;
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 20 } })
  public refresh(@Body() body: RefreshDto) {
    return this.sessions.refresh(body.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  public async logout(
    @Body() body: LogoutDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const sessionId = request.session.authSessionId;
    if (body?.refreshToken !== undefined) {
      const revoked = await this.sessions.logout(body.refreshToken);
      if (revoked && revoked === sessionId) await this.browser.clear(request, response);
      return;
    }
    if (sessionId || request.session.oauthPending || request.session.oauthBinding) {
      this.browser.assertOrigin(request);
      if (sessionId) await this.sessions.revoke(sessionId);
      await this.browser.clear(request, response);
    }
  }

  @ApiBearerAuth()
  @ApiCookieAuth('retcon-session')
  @Post('logout-all')
  @HttpCode(204)
  public async logoutAll(
    @Actor() actor: Principal,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.logoutAll(actor);
    if (request.session.authSessionId === actor.sid) await this.browser.clear(request, response);
  }

  @ApiBearerAuth()
  @ApiCookieAuth('retcon-session')
  @Post('change-password')
  @HttpCode(204)
  public changePassword(@Actor() actor: Principal, @Body() body: ChangePasswordDto) {
    return this.auth.changePassword(actor, body);
  }

  @ApiBearerAuth()
  @ApiCookieAuth('retcon-session')
  @Get('sessions')
  public listSessions(@Actor() actor: Principal) {
    return this.sessions.listSessions(actor);
  }

  @ApiBearerAuth()
  @ApiCookieAuth('retcon-session')
  @Delete('sessions/:id')
  @HttpCode(204)
  public async revokeSession(
    @Actor() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.revokeSession(actor, id);
    if (request.session.authSessionId === id) await this.browser.clear(request, response);
  }
}
