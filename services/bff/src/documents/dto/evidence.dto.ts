import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min, Max } from 'class-validator';
import { HandoverDto } from './handover.dto';
export class EvidenceDto extends HandoverDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(250) version!: number;
}
