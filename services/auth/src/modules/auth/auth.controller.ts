import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Principal } from '@retcon/contracts';
import { Actor, Public } from '@retcon/platform';
import { AuthService } from './auth.service';
import type { SessionMeta } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

function toSessionMeta(userAgent?: string, ipAddress?: string): SessionMeta {
  return {
    userAgent: userAgent ? userAgent.slice(0, 512) : null,
    ipAddress: ipAddress ? ipAddress.slice(0, 64) : null,
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 5 } })
  register(
    @Body() body: RegisterDto,
    @Headers('user-agent') userAgent?: string,
    @Ip() ipAddress?: string,
  ) {
    return this.auth.register(body, toSessionMeta(userAgent, ipAddress));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10 } })
  login(
    @Body() body: LoginDto,
    @Headers('user-agent') userAgent?: string,
    @Ip() ipAddress?: string,
  ) {
    return this.auth.login(body, toSessionMeta(userAgent, ipAddress));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 20 } })
  refresh(@Body() body: RefreshDto) {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Body() body: RefreshDto) {
    return this.auth.logout(body.refreshToken);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(204)
  logoutAll(@Actor() actor: Principal) {
    return this.auth.logoutAll(actor);
  }

  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(204)
  changePassword(@Actor() actor: Principal, @Body() body: ChangePasswordDto) {
    return this.auth.changePassword(actor, body);
  }

  @ApiBearerAuth()
  @Get('sessions')
  listSessions(@Actor() actor: Principal) {
    return this.auth.listSessions(actor);
  }

  @ApiBearerAuth()
  @Delete('sessions/:id')
  @HttpCode(204)
  revokeSession(@Actor() actor: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.revokeSession(actor, id);
  }
}
