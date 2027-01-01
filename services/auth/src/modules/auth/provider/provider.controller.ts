import { CompanyDto } from '../dto/company.dto';
import { Recaptcha } from '../guards/recaptcha.guard';
import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Principal } from '@retcon/contracts';
import { Actor, Public } from '@retcon/platform';
import type { Request, Response } from 'express';
import { TwoFactorCodeDto } from '../dto/two-factor-code.dto';
import { AuthProviderGuard } from '../guards/provider.guard';
import { requestSessionMeta } from '../request-session-meta';
import { ProviderService } from './provider.service';

@ApiTags('oauth')
@Controller('auth/oauth')
export class ProviderController {
  public constructor(private readonly providers: ProviderService) {}

  @Public()
  @UseGuards(AuthProviderGuard)
  @Post('register/:provider')
  @Throttle({ default: { limit: 5 } })
  @Recaptcha('register')
  @HttpCode(200)
  public register(@Req() request: Request, @Body() body: CompanyDto) {
    return this.providers.startRegistration(request, body);
  }

  @Public()
  @UseGuards(AuthProviderGuard)
  @Get('connect/:provider')
  @Throttle({ default: { limit: 10 } })
  public connect(@Req() request: Request) {
    return this.providers.connect(request);
  }

  @UseGuards(AuthProviderGuard)
  @Post('link/:provider')
  @Throttle({ default: { limit: 5 } })
  @HttpCode(200)
  public link(@Req() request: Request, @Actor() actor: Principal) {
    return this.providers.connect(request, actor);
  }

  @Public()
  @UseGuards(AuthProviderGuard)
  @Get('callback/:provider')
  @Throttle({ default: { limit: 20 } })
  public async callback(@Req() request: Request, @Res() response: Response) {
    response.redirect(await this.providers.callback(request, requestSessionMeta(request)));
  }

  @Public()
  @UseGuards(AuthProviderGuard)
  @Post('complete/:provider')
  @Throttle({ default: { limit: 10 } })
  @HttpCode(200)
  public complete(@Req() request: Request, @Body() body: TwoFactorCodeDto) {
    return this.providers.complete(request, body.code, requestSessionMeta(request));
  }
}
