import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Length, Matches, NotContains } from 'class-validator';
import { legalForms } from '../../organizations/company';
import type { LegalForm } from '../../organizations/company';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export class CompanyDto {
  @ApiProperty({ minLength: 2, maxLength: 160 })
  @Transform(trim)
  @IsString()
  @Length(2, 160)
  @NotContains('\0')
  organizationName!: string;
  @ApiProperty({ enum: [...legalForms] }) @Transform(trim) @IsIn(legalForms) legalForm!: LegalForm;
  @ApiProperty({ minLength: 1, maxLength: 160 })
  @Transform(trim)
  @IsString()
  @Length(1, 160)
  @NotContains('\0')
  name!: string;
  @ApiProperty({ description: 'International phone number including country code' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[ ()-]/g, '') : value,
  )
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone!: string;
}
