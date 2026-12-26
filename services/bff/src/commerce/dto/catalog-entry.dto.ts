import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { catalogKinds } from '@retcon/contracts';
import type { CatalogInput } from '@retcon/contracts';
import { IsIn, IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';

export class CatalogEntryDto implements CatalogInput {
  @ApiProperty({ enum: [...catalogKinds] }) @IsIn(catalogKinds) kind!: CatalogInput['kind'];
  @ApiProperty({ format: 'uuid' }) @IsUUID() entryId!: string;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) @Max(2147483646) unitPriceMinor!: number;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(3650)
  returnDays?: number;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483646)
  depositMinor?: number;
}
