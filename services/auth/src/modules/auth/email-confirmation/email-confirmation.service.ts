import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthChallenge } from '../entities/auth-challenge.entity';
import { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { ChallengesService } from '../challenges.service';
import { MailService } from '../mail/mail.service';
import { SessionsService } from '../sessions.service';

@Injectable()
export class EmailConfirmationService {
  public constructor(
    private readonly users: UsersService,
    private readonly challenges: ChallengesService,
    private readonly mail: MailService,
    private readonly sessions: SessionsService,
  ) {}

  public async request(email: string) {
    this.mail.requireConfigured();
    const user = await this.users.findByEmailForAuth(email);
    if (user?.active && user.organization?.active && !user.emailVerifiedAt) {
      await this.sendVerification(user);
    }
  }

  public sendVerification(user: User) {
    return this.challenges.sendPrivate(user, 'EMAIL_VERIFICATION');
  }

  public async confirm(token: string) {
    await this.challenges.redeem('EMAIL_VERIFICATION', token, async (user, _challenge, tx) => {
      await tx.getRepository(User).update(user.id, { emailVerifiedAt: new Date() });
    });
  }

  public async requestChange(user: User, newEmail: string) {
    if (user.email === newEmail) throw new BadRequestException('Enter a different email address');
    await this.challenges.send(user, 'EMAIL_CHANGE', newEmail);
  }

  public async confirmChange(token: string) {
    await this.challenges.redeem('EMAIL_CHANGE', token, async (user, challenge, tx) => {
      await tx.getRepository(User).update(user.id, {
        email: challenge.email,
        emailVerifiedAt: new Date(),
        securityVersion: user.securityVersion + 1,
      });
      await tx.getRepository(AuthChallenge).delete({ userId: user.id });
      await this.sessions.revokeUser(user.id, tx);
    });
  }
}
