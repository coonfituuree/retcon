import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import {
  IsUUID,
  ValidateIf,
  IsInt,
  Min,
  Max,
  Length,
  Matches,
  NotContains,
  IsBoolean,
} from 'class-validator';

export class VehicleWriteDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  vehicleId?: string;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483646)
  version?: number;
  @ApiProperty() @Length(1, 32) @Matches(/\S/) @NotContains('\0') plate!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) capacityGrams!: number;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) capacityCm3!: number;
  @ApiProperty() @IsBoolean() active!: boolean;
}
