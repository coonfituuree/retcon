import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { conflictDecisions } from '@retcon/contracts';
import type { ResolveRequest } from '@retcon/contracts';
import { IsIn, IsInt, Length, Matches, Max, Min, NotContains, ValidateIf } from 'class-validator';

export class ResolveConflictDto {
  @ApiProperty({ enum: [...conflictDecisions] })
  @IsIn(conflictDecisions)
  decision!: ResolveRequest['decision'];

  @ApiProperty({ maxLength: 500 })
  @Length(1, 500)
  @Matches(/\S/)
  @NotContains('\0')
  reason!: string;

  @ApiPropertyOptional({ description: 'Required only for REAPPLY. Use the current item version.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483646)
  reviewedVersion?: number;
}
