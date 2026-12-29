import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { IsUUID, IsInt, Min, Max, ValidateIf } from 'class-validator';

export class CargoPlanDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() lineId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() orderId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(1000000) planned!: number;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(50000000)
  unitGrams?: number;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(50000000)
  unitCm3?: number;
}
