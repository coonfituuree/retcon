import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Principal } from '@retcon/contracts';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { ChallengesService } from '../challenges.service';
import { AuthChallenge } from '../entities/auth-challenge.entity';
import { SessionsService } from '../sessions.service';

@Injectable()
export class TwoFactorAuthService {
  public constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
    private readonly challenges: ChallengesService,
    private readonly sessions: SessionsService,
  ) {}

  public async requestLogin(user: User) {
    this.assertVerified(user);
    await this.challenges.send(user, 'MFA_LOGIN');
  }

  public verifyLogin(user: User, code: string, tx: EntityManager) {
    return this.challenges.consumeCode(tx, user, 'MFA_LOGIN', code);
  }

  public async configure(actor: Principal, enabled: boolean, code?: string) {
    const type = enabled ? 'MFA_ENABLE' : 'MFA_DISABLE';
    const result = await this.db.transaction(async (tx) => {
      const user = await this.users.findActiveForAuth(actor.sub, tx);
      if (!user) throw new UnauthorizedException('User is no longer active');
      if (user.twoFactorEnabled === enabled) return { changed: false };
      this.assertVerified(user);
      if (!code) return { user };
      if (!(await this.challenges.consumeCode(tx, user, type, code))) return null;

      await tx.getRepository(User).update(user.id, {
        twoFactorEnabled: enabled,
        securityVersion: user.securityVersion + 1,
      });
      await tx.getRepository(AuthChallenge).delete({ userId: user.id });
      await this.sessions.revokeUser(user.id, tx, actor.sid);
      return { changed: true };
    });

    if (!result) throw new UnauthorizedException('Invalid or expired two-factor code');
    if (result.user) {
      await this.challenges.send(result.user, type);
      return { twoFactorRequired: true };
    }
    return { twoFactorEnabled: enabled };
  }

  private assertVerified(user: User) {
    if (!user.emailVerifiedAt) throw new BadRequestException('Confirm your email first');
  }
}
