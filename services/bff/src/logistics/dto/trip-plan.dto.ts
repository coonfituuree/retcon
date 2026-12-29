import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { maxStops } from '@retcon/contracts';

import { Type } from 'class-transformer';
import {
  IsUUID,
  ValidateIf,
  IsInt,
  Min,
  Max,
  Length,
  Matches,
  NotContains,
  IsISO8601,
  IsArray,
  ArrayMaxSize,
  IsObject,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { StopPlanDto } from './stop-plan.dto';

export class TripPlanDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  tripId?: string;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483646)
  version?: number;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @Length(1, 500)
  @Matches(/\S/)
  @NotContains('\0')
  reason?: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() driverId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() vehicleId!: string;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  startsAt!: string;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  endsAt!: string;
  @ApiProperty({ type: [StopPlanDto], maxItems: maxStops })
  @IsArray()
  @ArrayMaxSize(maxStops)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => StopPlanDto)
  @ArrayMinSize(1)
  stops!: StopPlanDto[];
}
