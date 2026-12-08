import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

export type AuthChallengeType =
  | 'EMAIL_VERIFICATION'
  | 'EMAIL_CHANGE'
  | 'PASSWORD_RESET'
  | 'MFA_LOGIN'
  | 'MFA_ENABLE'
  | 'MFA_DISABLE';

@Entity('auth_challenges')
@Index('auth_challenges_lookup_idx', ['type', 'tokenHash'])
export class AuthChallenge {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' }) userId!: string;
  @PrimaryColumn({ type: 'varchar', length: 24 }) type!: AuthChallengeType;
  @Column({ name: 'token_hash', type: 'char', length: 64, select: false }) tokenHash!: string;
  @Column({ type: 'varchar', length: 254 }) email!: string;
  @Column({ name: 'issued_at', type: 'timestamptz' }) issuedAt!: Date;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @Column({ type: 'integer', default: 0 }) attempts!: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
