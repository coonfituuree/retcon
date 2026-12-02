import { IsByteLength, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChangePasswordDto {
  @ApiProperty({ format: 'password', maxLength: 72 })
  @IsString()
  @IsByteLength(1, 72)
  currentPassword!: string;

  @ApiProperty({ format: 'password', minLength: 12, maxLength: 72 })
  @IsString()
  @IsByteLength(12, 72)
  @MinLength(12)
  newPassword!: string;
}
