import { ApiProperty } from '@nestjs/swagger';
import { maxCargo } from '@retcon/contracts';

import { Type } from 'class-transformer';
import {
  IsUUID,
  IsISO8601,
  IsArray,
  ArrayMaxSize,
  IsObject,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { CargoPlanDto } from './cargo-plan.dto';

export class StopPlanDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() linkId!: string;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  scheduledAt!: string;
  @ApiProperty({ type: [CargoPlanDto], maxItems: maxCargo })
  @IsArray()
  @ArrayMaxSize(maxCargo)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CargoPlanDto)
  @ArrayMinSize(1)
  cargo!: CargoPlanDto[];
}
