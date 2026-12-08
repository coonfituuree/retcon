import { ApiPropertyOptional } from '@nestjs/swagger';
import { Matches, ValidateIf } from 'class-validator';
import { CredentialsDto } from '../../../shared/dto/credentials.dto';

export class LoginDto extends CredentialsDto {
  @ApiPropertyOptional({ example: '123456' })
  @ValidateIf((_dto, value) => value !== undefined)
  @Matches(/^\d{6}$/)
  code?: string;
}
