import { Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TwoFactorCodeDto {
  @ApiProperty({ example: '123456' }) @Matches(/^\d{6}$/) code!: string;
}
