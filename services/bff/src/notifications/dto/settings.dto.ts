import { ApiProperty } from '@nestjs/swagger';
import { noticeKinds } from '@retcon/contracts';
import type { NoticeKind } from '@retcon/contracts';
import { IsArray, IsIn, ArrayUnique, ArrayMaxSize } from 'class-validator';
export class SettingsDto {
  @ApiProperty({ enum: [...noticeKinds], isArray: true })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(noticeKinds.length)
  @IsIn(noticeKinds, { each: true })
  muted!: NoticeKind[];
}
