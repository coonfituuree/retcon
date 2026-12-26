import { ApiProperty } from '@nestjs/swagger';
import { maxLines } from '@retcon/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsObject,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  NotContains,
  ValidateNested,
} from 'class-validator';
import { CatalogEntryDto } from './catalog-entry.dto';

export class PublishContractDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) @Max(2147483646) expectedVersion!: number;
  @ApiProperty() @Length(1, 2000) @Matches(/\S/) @NotContains('\0') terms!: string;
  @ApiProperty({ type: [CatalogEntryDto], maxItems: maxLines })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxLines)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CatalogEntryDto)
  catalog!: CatalogEntryDto[];
}
