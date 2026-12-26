import { ApiPropertyOptional } from '@nestjs/swagger';
import { conflictStates } from '@retcon/contracts';
import type { ConflictQuery } from '@retcon/contracts';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class ConflictQueryDto implements ConflictQuery {
  @ApiPropertyOptional({ enum: [...conflictStates], default: 'OPEN' })
  @IsIn(conflictStates)
  state: ConflictQuery['state'] = 'OPEN';

  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() itemId?: string;
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
