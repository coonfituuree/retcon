import { Transform } from 'class-transformer';
import { IsByteLength, IsString, Length, MinLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MatchesPassword } from './matches-password.decorator';
import { CredentialsDto } from '../../../shared/dto/credentials.dto';

export class RegisterDto extends CredentialsDto {
  @ApiProperty({ minLength: 2, maxLength: 160 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 160)
  organizationName!: string;
  @IsString() @IsByteLength(12, 72) @MinLength(12) declare password: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 160 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  @Length(1, 160)
  name?: string;

  @ApiPropertyOptional({ format: 'password' })
  @ValidateIf((_dto, value) => value !== undefined)
  @MatchesPassword()
  passwordRepeat?: string;
}
