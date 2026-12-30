import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
export class SiteKeyDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() linkId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() siteId!: string;
}
