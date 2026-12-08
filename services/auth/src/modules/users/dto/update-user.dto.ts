import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsByteLength,
  IsEmail,
  IsIn,
  ValidateIf,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ROLES } from '@retcon/contracts';
import type { Role } from '@retcon/contracts';

export class UpdateUserDto {
  @ApiPropertyOptional({ format: 'email' })
  @ValidateIf((_dto, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ enum: ROLES })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsIn(ROLES)
  role?: Role;

  @ApiPropertyOptional()
  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ format: 'password', minLength: 12, maxLength: 72 })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  @IsByteLength(12, 72)
  @MinLength(12)
  password?: string;
}
