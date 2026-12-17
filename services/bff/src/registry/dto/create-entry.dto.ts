import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EntryFields } from '@retcon/contracts';
import type { PartnerRole, ReturnPolicy } from '@retcon/contracts';

export class CreateEntryDto extends EntryFields {
  @ApiProperty({ example: 'CRATE-01' }) declare code: string;
  @ApiProperty({ example: 'Reusable crate' }) declare name: string;
  @ApiPropertyOptional({ enum: ['SUPPLIER', 'SELLER', 'BOTH'] }) declare partnerRole?: PartnerRole;
  @ApiPropertyOptional() declare address?: string;
  @ApiPropertyOptional({ format: 'uuid' }) declare counterpartyId?: string;
  @ApiPropertyOptional() declare unit?: string;
  @ApiPropertyOptional({ enum: ['RETURNABLE', 'NON_RETURNABLE'] })
  declare returnPolicy?: ReturnPolicy;
}
