import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsUUID, Max, Min } from 'class-validator';
import type { SettlementScope } from '@retcon/contracts';

export class SettlementScopeDto implements SettlementScope {
  @ApiProperty({ format: 'uuid' }) @IsUUID() linkId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() siteId!: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) contractVersion!: number;
}
