import { ApiPropertyOptional } from '@nestjs/swagger';
import { Matches, ValidateIf } from 'class-validator';

export class LogoutDto {
  @ApiPropertyOptional()
  @ValidateIf((_dto, value) => value !== undefined)
  @Matches(/^[a-f0-9]{96}$/)
  refreshToken?: string;
}
