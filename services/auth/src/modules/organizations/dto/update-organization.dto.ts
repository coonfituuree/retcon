import { Transform } from 'class-transformer';
import { ValidateIf, NotContains, IsString, Length } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateOrganizationDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 160 })
  @ValidateIf((_, value) => value !== undefined)
  @NotContains('\0')
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 160)
  name?: string;
}
