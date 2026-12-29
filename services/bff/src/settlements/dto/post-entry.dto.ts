import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  maxAllocations,
  minorPattern,
  paymentPurposes,
  settlementActions,
} from '@retcon/contracts';
import type { PaymentPurpose, SettlementAction } from '@retcon/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsUUID,
  Length,
  Matches,
  NotContains,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { AllocationDto } from './allocation.dto';

const supplied = (_: unknown, v: unknown) => v !== undefined;
export class PostEntryDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty({ enum: [...settlementActions] }) @IsIn(settlementActions) action!: SettlementAction;
  @ApiPropertyOptional({ enum: [...paymentPurposes] })
  @ValidateIf(supplied)
  @IsIn(paymentPurposes)
  purpose?: PaymentPurpose;
  @ApiPropertyOptional({ example: '100000' })
  @ValidateIf(supplied)
  @Matches(minorPattern)
  amountMinor?: string;
  @ApiPropertyOptional()
  @ValidateIf(supplied)
  @Length(1, 120)
  @Matches(/\S/)
  @NotContains('\0')
  reference?: string;
  @ApiPropertyOptional()
  @ValidateIf(supplied)
  @Length(1, 500)
  @Matches(/\S/)
  @NotContains('\0')
  reason?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @ValidateIf(supplied) @IsUUID() paymentId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @ValidateIf(supplied) @IsUUID() targetId?: string;
  @ApiPropertyOptional({ type: [AllocationDto], maxItems: maxAllocations })
  @IsArray()
  @ArrayMaxSize(maxAllocations)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  allocations: AllocationDto[] = [];
}
