import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { RegistryKindDto } from './registry-kind.dto';

export class EntryKeyDto extends RegistryKindDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}
