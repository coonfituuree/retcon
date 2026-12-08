import { IsByteLength, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { EmailDto } from './email.dto';

export class CredentialsDto extends EmailDto {
  @ApiProperty({ format: 'password', maxLength: 72 })
  @IsString()
  @IsByteLength(1, 72)
  password!: string;
}
