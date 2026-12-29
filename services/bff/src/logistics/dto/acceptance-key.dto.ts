import { ApiProperty } from '@nestjs/swagger';

import { IsUUID, IsInt, Min, Max } from 'class-validator';

export class AcceptanceKeyDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() orderId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) version!: number;
}
