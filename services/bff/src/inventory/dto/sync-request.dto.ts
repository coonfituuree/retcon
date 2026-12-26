import { ApiProperty } from '@nestjs/swagger';
import { maxSyncBatch } from '@retcon/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsObject,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { ObservationDto } from './observation.dto';

export class SyncRequestDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() deviceId!: string;

  @ApiProperty({ type: [ObservationDto], minItems: 1, maxItems: maxSyncBatch })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxSyncBatch)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ObservationDto)
  operations!: ObservationDto[];
}
