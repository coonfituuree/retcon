import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { PeriodDto } from './period.dto';
export class AccountDto extends PeriodDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) contractVersion!: number;
}
