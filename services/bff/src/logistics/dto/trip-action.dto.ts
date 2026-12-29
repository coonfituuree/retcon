import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { tripOperations, maxCargo } from '@retcon/contracts';
import type { TripOperation } from '@retcon/contracts';
import { Type } from 'class-transformer';
import {
  IsUUID,
  IsInt,
  Min,
  Max,
  IsIn,
  ValidateIf,
  Length,
  Matches,
  NotContains,
  IsArray,
  ArrayMaxSize,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { ReportedQuantityDto } from './reported-quantity.dto';
import { AcceptanceKeyDto } from './acceptance-key.dto';

export class TripActionDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) version!: number;
  @ApiProperty({ enum: [...tripOperations] }) @IsIn(tripOperations) action!: TripOperation;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  stopId?: string;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @Length(1, 500)
  @Matches(/\S/)
  @NotContains('\0')
  reason?: string;
  @ApiPropertyOptional({ type: [ReportedQuantityDto], maxItems: maxCargo })
  @IsArray()
  @ArrayMaxSize(maxCargo)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ReportedQuantityDto)
  quantities: ReportedQuantityDto[] = [];
  @ApiPropertyOptional({ type: [AcceptanceKeyDto], maxItems: maxCargo })
  @IsArray()
  @ArrayMaxSize(maxCargo)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AcceptanceKeyDto)
  acceptances: AcceptanceKeyDto[] = [];
}
