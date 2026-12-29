import { ApiPropertyOptional } from '@nestjs/swagger';
import { settlementViews } from '@retcon/contracts';
import type { SettlementView } from '@retcon/contracts';
import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min } from 'class-validator';

export class StatementQueryDto {
  @ApiPropertyOptional({ enum: [...settlementViews], default: 'ENTRIES' })
  @IsIn(settlementViews)
  view: SettlementView = 'ENTRIES';
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
