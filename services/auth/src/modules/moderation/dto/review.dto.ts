import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsUUID,
  IsIn,
  IsInt,
  Min,
  Max,
  IsString,
  NotContains,
  Length,
  ValidateIf,
} from 'class-validator';

export const reviewActions = [
  'CONTACT',
  'APPROVE',
  'REJECT',
  'REOPEN',
  'SUSPEND',
  'RESTORE',
] as const;
const channels = ['PHONE', 'EMAIL'] as const;
const supplied = (_: unknown, value: unknown) => value !== undefined;
export class ReviewDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) version!: number;
  @ApiProperty({ enum: [...reviewActions] })
  @IsIn(reviewActions)
  action!: (typeof reviewActions)[number];
  @ApiPropertyOptional({ enum: [...channels] })
  @ValidateIf(supplied)
  @IsIn(channels)
  channel?: (typeof channels)[number];
  @ApiPropertyOptional({ maxLength: 1000 })
  @ValidateIf(supplied)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 1000)
  @NotContains('\0')
  note?: string;
}
