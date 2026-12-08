import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Role } from '@retcon/contracts';
import { Organization } from '../../organizations/entities/organization.entity';

@Entity('users')
@Index('users_tenant_idx', ['tenantId', 'id'])
export class User {
  @PrimaryColumn('uuid') id!: string;
  @Column({ name: 'tenant_id', type: 'uuid' }) tenantId!: string;
  @Column({ type: 'varchar', length: 254, unique: true }) email!: string;
  @Column({ name: 'password_hash', type: 'text', nullable: true, select: false }) passwordHash!:
    string | null;
  @Column({ type: 'varchar', length: 16 }) role!: Role;
  @Column({ name: 'display_name', type: 'varchar', length: 160, nullable: true }) displayName!:
    string | null;
  @Column({ type: 'text', nullable: true }) picture!: string | null;
  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  emailVerifiedAt!: Date | null;
  @Column({ name: 'email_confirmation_required', type: 'boolean', default: false })
  emailConfirmationRequired!: boolean;
  @Column({ name: 'two_factor_enabled', type: 'boolean', default: false })
  twoFactorEnabled!: boolean;
  @Column({ name: 'security_version', type: 'integer', default: 0 }) securityVersion!: number;
  @Column({ type: 'boolean', default: true }) active!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tenant_id' })
  organization!: Organization;
}
