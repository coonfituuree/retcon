import { ApiProperty } from '@nestjs/swagger';
import { maxLines } from '@retcon/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsObject,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { RequestLineDto } from './request-line.dto';

export class CreateOrderDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() siteId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) contractVersion!: number;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  windowStart!: string;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  windowEnd!: string;
  @ApiProperty({ type: [RequestLineDto], maxItems: maxLines })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxLines)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => RequestLineDto)
  lines!: RequestLineDto[];
}
