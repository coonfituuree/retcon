import { ApiProperty } from '@nestjs/swagger';
import { maxLinkedSites } from '@retcon/contracts';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class InvitePartnerDto {
  @ApiProperty({ format: 'uuid', description: 'Organization ID shared by the seller' })
  @IsUUID()
  sellerId!: string;

  @ApiProperty({ format: 'uuid', description: 'Seller record in the supplier directory' })
  @IsUUID()
  counterpartyId!: string;

  @ApiProperty({ type: [String], minItems: 1, maxItems: maxLinkedSites })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxLinkedSites)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  siteIds!: string[];
}
