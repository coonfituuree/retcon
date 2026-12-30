import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, IsInt, Min, Max, IsISO8601, IsBoolean } from 'class-validator';
import type { TransferSample } from '@retcon/contracts';
export class SampleDto implements TransferSample {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() itemId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() siteId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) version!: number;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  observedAt!: string;
  @ApiProperty() @IsBoolean() connected!: boolean;
  @ApiProperty() @IsInt() @Min(1) @Max(10000) attempts!: number;
}
