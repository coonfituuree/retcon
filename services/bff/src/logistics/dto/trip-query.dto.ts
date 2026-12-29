import { ApiPropertyOptional } from '@nestjs/swagger';
import { tripStates } from '@retcon/contracts';
import type { TripState } from '@retcon/contracts';

import { ValidateIf, IsUUID, IsIn } from 'class-validator';
import { FleetQueryDto } from './fleet-query.dto';

export class TripQueryDto extends FleetQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  driverId?: string;
  @ApiPropertyOptional({ enum: [...tripStates] })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(tripStates)
  state?: TripState;
}
