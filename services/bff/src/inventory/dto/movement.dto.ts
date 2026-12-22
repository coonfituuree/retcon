import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InventoryCommand, inventoryActions } from '@retcon/contracts';
import type { InventoryAction } from '@retcon/contracts';

export class MovementDto extends InventoryCommand {
  @ApiProperty({ format: 'uuid' }) declare operationId: string;
  @ApiProperty({ enum: [...inventoryActions] }) declare action: InventoryAction;
  @ApiPropertyOptional({ format: 'uuid' }) declare itemId?: string;
  @ApiPropertyOptional({ minimum: 1 }) declare version?: number;
  @ApiPropertyOptional({ format: 'uuid' }) declare typeId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) declare siteId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) declare linkId?: string;
  @ApiPropertyOptional({ minimum: 1, maximum: 1000000 }) declare quantity?: number;
  @ApiPropertyOptional({ enum: ['READY', 'DAMAGED'] }) declare condition?: 'READY' | 'DAMAGED';
  @ApiPropertyOptional({ maxLength: 500 }) declare reason?: string;
}
