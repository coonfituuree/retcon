import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('oauth_accounts')
@Index('oauth_accounts_user_provider_idx', ['userId', 'provider'], { unique: true })
export class OAuthAccount {
  @PrimaryColumn({ type: 'varchar', length: 16 }) provider!: 'google';
  @PrimaryColumn({ type: 'varchar', length: 255 }) subject!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
