import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';
import type { Allocation } from '@retcon/contracts';

export class AllocationDto implements Allocation {
  @ApiProperty({ format: 'uuid' }) @IsUUID() targetId!: string;
  @ApiProperty({ example: '50000' }) @Matches(/^[1-9][0-9]{0,17}$/) amountMinor!: string;
}
