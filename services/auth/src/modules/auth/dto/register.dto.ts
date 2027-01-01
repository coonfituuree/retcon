import { IsByteLength, IsString, MinLength, ValidateIf } from 'class-validator';
import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { MatchesPassword } from './matches-password.decorator';
import { CredentialsDto } from '../../../shared/dto/credentials.dto';
import { CompanyDto } from './company.dto';

export class RegisterDto extends IntersectionType(CredentialsDto, CompanyDto) {
  @IsString() @IsByteLength(12, 72) @MinLength(12) declare password: string;

  @ApiPropertyOptional({ format: 'password' })
  @ValidateIf((_dto, value) => value !== undefined)
  @MatchesPassword()
  passwordRepeat?: string;
}
