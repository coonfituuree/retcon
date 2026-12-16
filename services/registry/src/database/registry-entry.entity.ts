import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { PartnerRole, RegistryKind, ReturnPolicy } from '@retcon/contracts';

@Entity('registry_entries')
export class RegistryRecord {
  @PrimaryColumn('uuid') id!: string;
  @Column({ name: 'tenant_id', type: 'uuid' }) tenantId!: string;
  @Column('text') kind!: RegistryKind;
  @Column('varchar', { length: 48 }) code!: string;
  @Column('varchar', { length: 160 }) name!: string;
  @Column({ name: 'partner_role', type: 'text', nullable: true }) partnerRole!: PartnerRole | null;
  @Column('varchar', { length: 320, nullable: true }) address!: string | null;
  @Column({ name: 'counterparty_id', type: 'uuid', nullable: true }) counterpartyId!: string | null;
  @Column('varchar', { length: 24, nullable: true }) unit!: string | null;
  @Column({ name: 'return_policy', type: 'text', nullable: true })
  returnPolicy!: ReturnPolicy | null;
  @Column('boolean') active!: boolean;
  @Column('integer') version!: number;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
  @Column({ name: 'updated_by', type: 'uuid' }) updatedBy!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
