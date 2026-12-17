import { ApiPropertyOptional } from '@nestjs/swagger';
import { linkSides, visibleLinkStates } from '@retcon/contracts';
import type { LinkSide, VisibleLinkState } from '@retcon/contracts';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListPartnerLinksDto {
  @ApiPropertyOptional({
    enum: [...linkSides],
    description: "Current organization's role in the relationship",
  })
  @IsOptional()
  @IsIn(linkSides)
  side?: LinkSide;

  @ApiPropertyOptional({ enum: [...visibleLinkStates], default: 'ACTIVE' })
  @IsIn(visibleLinkStates)
  state: VisibleLinkState = 'ACTIVE';

  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
