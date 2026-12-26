import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDefined, IsISO8601, IsObject, Matches, ValidateNested } from 'class-validator';
import { MovementDto } from './movement.dto';

export class ObservationDto {
  @ApiProperty({ format: 'date-time', example: '2026-12-23T09:00:00+05:00' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/)
  observedAt!: string;

  @ApiProperty({ type: MovementDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => MovementDto)
  command!: MovementDto;
}
