import { ApiProperty } from '@nestjs/swagger';

import { IsUUID, IsInt, Min, Max } from 'class-validator';

export class ReportedQuantityDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() lineId!: string;
  @ApiProperty() @IsInt() @Min(0) @Max(1000000) quantity!: number;
}
