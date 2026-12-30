import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
export class OrderDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() linkId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() orderId!: string;
}
