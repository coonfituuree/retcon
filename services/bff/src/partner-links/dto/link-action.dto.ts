import { ApiProperty } from '@nestjs/swagger';
import { linkActions } from '@retcon/contracts';
import type { LinkAction } from '@retcon/contracts';
import { IsIn, IsUUID } from 'class-validator';

export class LinkActionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;

  @ApiProperty({ enum: [...linkActions] })
  @IsIn(linkActions)
  action!: LinkAction;
}
