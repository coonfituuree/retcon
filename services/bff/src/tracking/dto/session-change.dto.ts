import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { trackingActions } from '@retcon/contracts';
import type { TrackingAction } from '@retcon/contracts';
import { IsIn, IsInt, IsISO8601, IsUUID, Max, Min, ValidateIf } from 'class-validator';

const supplied = (_: unknown, v: unknown) => v !== undefined;
export class SessionChangeDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty({ enum: [...trackingActions] }) @IsIn(trackingActions) action!: TrackingAction;
  @ApiProperty({ format: 'uuid' }) @IsUUID() deviceId!: string;
  @ApiPropertyOptional({ format: 'uuid' }) @ValidateIf(supplied) @IsUUID() sessionId?: string;
  @ApiPropertyOptional() @ValidateIf(supplied) @IsInt() @Min(1) @Max(2147483646) version?: number;
  @ApiPropertyOptional({ format: 'uuid' }) @ValidateIf(supplied) @IsUUID() stopId?: string;
  @ApiPropertyOptional({ format: 'date-time' })
  @ValidateIf(supplied)
  @IsISO8601({ strict: true, strictSeparator: true })
  estimatedArrivalAt?: string;
}
