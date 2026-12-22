import { BadRequestException, Injectable } from '@nestjs/common';
import { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { ChallengesService } from '../challenges.service';
import { AuthChallenge } from '../entities/auth-challenge.entity';
import { MailService } from '../mail/mail.service';
import { SessionsService } from '../sessions.service';

@Injectable()
export class PasswordRecoveryService {
  public constructor(
    private readonly users: UsersService,
    private readonly challenges: ChallengesService,
    private readonly mail: MailService,
    private readonly sessions: SessionsService,
  ) {}

  public async request(email: string) {
    this.mail.requireConfigured();
    const user = await this.users.findByEmailForAuth(email);
    if (user?.active && user.organization?.active && user.passwordHash) {
      await this.challenges.sendPrivate(user, 'PASSWORD_RESET');
    }
  }

  public async reset(token: string, password: string) {
    const passwordHash = await this.users.hashPassword(password);
    await this.challenges.redeem('PASSWORD_RESET', token, async (user, _challenge, tx) => {
      if (!user.passwordHash) throw new BadRequestException('Invalid or expired email token');

      await tx.getRepository(User).update(user.id, {
        passwordHash,
        securityVersion: user.securityVersion + 1,
      });
      await tx.getRepository(AuthChallenge).delete({ userId: user.id });
      await this.sessions.revokeUser(user.id, tx);
    });
  }
}
