import { Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class EmailTokenDto {
  @ApiProperty() @Matches(/^[a-f0-9]{64}$/) token!: string;
}
