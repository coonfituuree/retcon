import { ApiPropertyOptional } from '@nestjs/swagger';
import { orderStates } from '@retcon/contracts';
import type { OrderState } from '@retcon/contracts';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PageDto } from './page.dto';

export class OrderQueryDto extends PageDto {
  @ApiPropertyOptional({ enum: [...orderStates] })
  @IsOptional()
  @IsIn(orderStates)
  state?: OrderState;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() siteId?: string;
}
