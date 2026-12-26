import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { maxReceipts, orderActions } from '@retcon/contracts';
import type { OrderAction } from '@retcon/contracts';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  NotContains,
  ValidateIf,
} from 'class-validator';

export class OrderChangeDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) version!: number;
  @ApiProperty({ enum: [...orderActions] }) @IsIn(orderActions) action!: OrderAction;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  lineId?: string;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(1000000)
  quantity?: number;
  @ApiPropertyOptional({ type: [String], maxItems: maxReceipts })
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxReceipts)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  receiptIds?: string[];
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @Length(1, 500)
  @Matches(/\S/)
  @NotContains('\0')
  reason?: string;
}
