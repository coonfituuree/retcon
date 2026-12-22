import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Principal } from '@retcon/contracts';
import { Actor } from '@retcon/platform';
import { IsBoolean, Matches, ValidateIf } from 'class-validator';
import { TwoFactorAuthService } from './two-factor-auth.service';

class ConfigureTwoFactorDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;

  @ApiPropertyOptional({ example: '123456' })
  @ValidateIf((_dto, value) => value !== undefined)
  @Matches(/^\d{6}$/)
  code?: string;
}

@ApiTags('two-factor')
@ApiBearerAuth()
@ApiCookieAuth('retcon-session')
@Controller('auth/two-factor')
export class TwoFactorAuthController {
  public constructor(private readonly twoFactor: TwoFactorAuthService) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 10 } })
  public configure(@Actor() actor: Principal, @Body() body: ConfigureTwoFactorDto) {
    return this.twoFactor.configure(actor, body.enabled, body.code);
  }
}
