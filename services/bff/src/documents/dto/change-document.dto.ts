import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { documentActions, maxEvidenceBytes } from '@retcon/contracts';
import type { DocumentAction } from '@retcon/contracts';
import {
  IsUUID,
  IsIn,
  IsInt,
  Min,
  Max,
  IsString,
  ValidateIf,
  MaxLength,
  IsBase64,
} from 'class-validator';
const supplied = (_: unknown, v: unknown) => v !== undefined;
export class ChangeDocumentDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() operationId!: string;
  @ApiProperty({ enum: [...documentActions] }) @IsIn(documentActions) action!: DocumentAction;
  @ApiProperty() @IsInt() @Min(0) @Max(249) version!: number;
  @ApiPropertyOptional() @ValidateIf(supplied) @IsString() @MaxLength(1500) note?: string;
  @ApiPropertyOptional()
  @ValidateIf(supplied)
  @IsInt()
  @Min(0)
  @Max(1000000)
  declaredQuantity?: number;
  @ApiPropertyOptional({ format: 'byte' })
  @ValidateIf(supplied)
  @MaxLength(4 * Math.ceil(maxEvidenceBytes / 3))
  @IsBase64()
  evidenceBase64?: string;
}
