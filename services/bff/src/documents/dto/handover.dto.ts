import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min, Max } from 'class-validator';
import { OrderDto } from './order.dto';
export class HandoverDto extends OrderDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) fulfillmentVersion!: number;
}
