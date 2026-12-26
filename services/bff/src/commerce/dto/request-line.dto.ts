import { ApiProperty } from '@nestjs/swagger';
import { directions } from '@retcon/contracts';
import type { Direction } from '@retcon/contracts';
import { IsIn, IsInt, IsUUID, Max, Min } from 'class-validator';

export class RequestLineDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() entryId!: string;
  @ApiProperty({ enum: [...directions] }) @IsIn(directions) direction!: Direction;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) @Max(1000000) quantity!: number;
}
