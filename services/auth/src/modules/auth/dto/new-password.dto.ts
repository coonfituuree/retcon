import { IsByteLength, IsString, MinLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MatchesPassword } from './matches-password.decorator';

export class NewPasswordDto {
  @ApiProperty({ format: 'password', minLength: 12, maxLength: 72 })
  @IsString()
  @IsByteLength(12, 72)
  @MinLength(12)
  password!: string;

  @ApiPropertyOptional({ format: 'password' })
  @ValidateIf((_dto, value) => value !== undefined)
  @MatchesPassword()
  passwordRepeat?: string;
}
