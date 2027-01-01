import type { LegalForm, CompanyStatus } from '../company';
import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('organizations')
export class Organization {
  @PrimaryColumn('uuid') id!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'varchar', name: 'legal_form', length: 8, nullable: true })
  legalForm!: LegalForm | null;
  @Column({ type: 'text', name: 'review_status', default: 'PENDING' }) reviewStatus!: CompanyStatus;
  @Column({ type: 'int', name: 'review_version', default: 1 }) reviewVersion!: number;
  @Column({ type: 'boolean', default: false }) active!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
