import { ApiProperty } from '@nestjs/swagger';
import { maxPositionBatch } from '@retcon/contracts';
import { Type } from 'class-transformer';
import {
  IsUUID,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { PositionInputDto } from './position-input.dto';

export class PositionBatchDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() sessionId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() deviceId!: string;
  @ApiProperty({ type: [PositionInputDto], maxItems: maxPositionBatch })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxPositionBatch)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => PositionInputDto)
  points!: PositionInputDto[];
}
