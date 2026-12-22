import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Principal } from '@retcon/contracts';
import { Actor, Public } from '@retcon/platform';
import { IsByteLength, IsString, ValidateIf } from 'class-validator';
import { EmailDto } from '../../../shared/dto/email.dto';
import { AuthService } from '../auth.service';
import { EmailTokenDto } from '../dto/email-token.dto';
import { Recaptcha } from '../guards/recaptcha.guard';
import { EmailConfirmationService } from './email-confirmation.service';

class ChangeEmailDto extends EmailDto {
  @ApiPropertyOptional({ format: 'password', maxLength: 72 })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  @IsByteLength(1, 72)
  currentPassword?: string;
}

@ApiTags('email-confirmation')
@Controller('auth/email-confirmation')
export class EmailConfirmationController {
  public constructor(
    private readonly email: EmailConfirmationService,
    private readonly auth: AuthService,
  ) {}

  @Public()
  @Post()
  @HttpCode(204)
  @Throttle({ default: { limit: 10 } })
  public confirm(@Body() body: EmailTokenDto) {
    return this.email.confirm(body.token);
  }

  @Public()
  @Post('request')
  @HttpCode(202)
  @Recaptcha('email_confirmation')
  @Throttle({ default: { limit: 5 } })
  public request(@Body() body: EmailDto) {
    return this.email.request(body.email);
  }

  @ApiBearerAuth()
  @ApiCookieAuth('retcon-session')
  @Post('change')
  @HttpCode(202)
  @Throttle({ default: { limit: 5 } })
  public requestChange(@Actor() actor: Principal, @Body() body: ChangeEmailDto) {
    return this.auth.requestEmailChange(actor, body.email, body.currentPassword);
  }

  @Public()
  @Post('change/confirm')
  @HttpCode(204)
  @Throttle({ default: { limit: 10 } })
  public confirmChange(@Body() body: EmailTokenDto) {
    return this.email.confirmChange(body.token);
  }
}
