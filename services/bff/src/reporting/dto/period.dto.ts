import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';
export class PeriodDto {
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  from!: string;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  to!: string;
}
