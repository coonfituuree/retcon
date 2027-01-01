import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import { IsOptional, IsIn, IsInt, Min, Max, IsString, Length, NotContains } from 'class-validator';
import { legalForms, companyStatuses } from '../../organizations/company';
import type { LegalForm, CompanyStatus } from '../../organizations/company';

export class ApplicationsQueryDto {
  @ApiPropertyOptional({ enum: [...companyStatuses] })
  @IsOptional()
  @IsIn(companyStatuses)
  status?: CompanyStatus;
  @ApiPropertyOptional({ enum: [...legalForms] })
  @IsOptional()
  @IsIn(legalForms)
  legalForm?: LegalForm;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @NotContains('\0')
  @Length(1, 160)
  search?: string;
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
