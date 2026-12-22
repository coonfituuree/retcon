import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '@retcon/platform';
import { Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { EmailDto } from '../../../shared/dto/email.dto';
import { NewPasswordDto } from '../dto/new-password.dto';
import { Recaptcha } from '../guards/recaptcha.guard';
import { PasswordRecoveryService } from './password-recovery.service';

class ResetPasswordDto extends NewPasswordDto {
  @ApiProperty() @Matches(/^[a-f0-9]{64}$/) token!: string;
}

@ApiTags('password-recovery')
@Public()
@Controller('auth/password-recovery')
export class PasswordRecoveryController {
  public constructor(private readonly passwords: PasswordRecoveryService) {}

  @Post('reset')
  @HttpCode(202)
  @Recaptcha('password_reset')
  @Throttle({ default: { limit: 5 } })
  public request(@Body() body: EmailDto) {
    return this.passwords.request(body.email);
  }

  @Post('new')
  @HttpCode(204)
  @Recaptcha('new_password')
  @Throttle({ default: { limit: 10 } })
  public reset(@Body() body: ResetPasswordDto) {
    return this.passwords.reset(body.token, body.password);
  }
}
