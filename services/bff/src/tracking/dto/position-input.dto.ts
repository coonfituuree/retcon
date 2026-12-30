import { ApiProperty } from '@nestjs/swagger';
import type { PositionInput } from '@retcon/contracts';
import { IsInt, IsNumber, IsISO8601, IsPositive, Max, Min } from 'class-validator';

export class PositionInputDto implements PositionInput {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) sequence!: number;
  @ApiProperty() @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @ApiProperty() @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @ApiProperty() @IsNumber() @IsPositive() @Max(100000) accuracyMeters!: number;
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  observedAt!: string;
}
