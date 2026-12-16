import { ApiProperty } from '@nestjs/swagger';
import { registryKinds } from '@retcon/contracts';
import type { RegistryKind } from '@retcon/contracts';
import { IsIn } from 'class-validator';

export class RegistryKindDto {
  @ApiProperty({ enum: [...registryKinds] })
  @IsIn(registryKinds)
  kind!: RegistryKind;
}
