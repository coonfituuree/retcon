import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { CreateEntryDto } from './create-entry.dto';

export class ReplaceEntryDto extends CreateEntryDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  version!: number;

  @ApiProperty()
  @IsBoolean()
  active!: boolean;
}
