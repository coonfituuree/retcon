import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Principal } from '@retcon/contracts';
import { compare, hash } from 'bcrypt';
import { DataSource } from 'typeorm';
import { underReview } from '../organizations/company';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { EmailConfirmationService } from './email-confirmation/email-confirmation.service';
import { AuthChallenge } from './entities/auth-challenge.entity';
import { RegistrationService } from './registration.service';
import { SessionsService } from './sessions.service';
import type { SessionMeta } from './sessions.service';
import { TwoFactorAuthService } from './two-factor-auth/two-factor-auth.service';

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;

  public constructor(
    private readonly db: DataSource,
    config: ConfigService,
    private readonly users: UsersService,
    private readonly registration: RegistrationService,
    private readonly sessions: SessionsService,
    private readonly email: EmailConfirmationService,
    private readonly twoFactor: TwoFactorAuthService,
  ) {
    this.dummyHash = hash(
      randomBytes(32).toString('hex'),
      config.getOrThrow<number>('auth.bcryptSaltRounds'),
    );
  }

  public async register(input: RegisterDto) {
    this.registration.requireOpen();
    const passwordHash = await this.users.hashPassword(input.password);
    const user = await this.db.transaction((tx) =>
      this.registration.submit(tx, input, { email: input.email, passwordHash }),
    );
    if (user.emailConfirmationRequired) await this.email.sendVerification(user);
    return {
      applicationId: user.tenantId,
      status: 'PENDING',
      verificationRequired: user.emailConfirmationRequired,
    };
  }

  public async login(input: LoginDto, meta: SessionMeta) {
    const user = await this.users.findByEmailForAuth(input.email);
    const valid = await compare(input.password, user?.passwordHash ?? (await this.dummyHash));
    if (!user?.passwordHash || !user.active || !user.organization || !valid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (!user.organization.active) {
      return {
        response: {
          applicationId: user.tenantId,
          status: user.organization.reviewStatus,
          verificationRequired:
            underReview(user.organization.reviewStatus) &&
            user.emailConfirmationRequired &&
            !user.emailVerifiedAt,
        },
      };
    }
    if (user.emailConfirmationRequired && !user.emailVerifiedAt) {
      await this.email.sendVerification(user);
      return { response: { verificationRequired: true } };
    }

    const result = await this.db.transaction(async (tx) => {
      const current = await this.users.findActiveForAuth(user.id, tx);
      if (!current || current.securityVersion !== user.securityVersion) return null;
      if (current.twoFactorEnabled) {
        if (!input.code) return { challengeUser: current };
        if (!(await this.twoFactor.verifyLogin(current, input.code, tx))) return null;
      }
      return this.sessions.createSession(tx, current, meta);
    });
    if (!result) throw new UnauthorizedException('Invalid credentials or two-factor code');
    if ('challengeUser' in result) {
      await this.twoFactor.requestLogin(result.challengeUser);
      return { response: { twoFactorRequired: true } };
    }
    return result;
  }

  public async changePassword(actor: Principal, input: ChangePasswordDto) {
    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }
    const user = await this.verifyCurrentPassword(actor, input.currentPassword);
    const passwordHash = await this.users.hashPassword(input.newPassword);

    await this.db.transaction(async (tx) => {
      const current = await this.users.findActiveForAuth(user.id, tx);
      if (!current || current.securityVersion !== user.securityVersion) {
        throw new UnauthorizedException('Credentials changed, sign in again');
      }
      await tx.getRepository(User).update(user.id, {
        passwordHash,
        securityVersion: current.securityVersion + 1,
      });
      await tx.getRepository(AuthChallenge).delete({ userId: user.id });
      await this.sessions.revokeUser(user.id, tx, actor.sid);
    });
  }

  public async requestEmailChange(actor: Principal, email: string, currentPassword?: string) {
    const user = await this.verifyCurrentPassword(actor, currentPassword, true);
    await this.email.requestChange(user, email);
  }

  private async verifyCurrentPassword(actor: Principal, password?: string, allowOAuth = false) {
    const user = await this.users.findActiveForAuth(actor.sub);
    if (user && !user.passwordHash && allowOAuth) return user;
    const valid = await compare(password ?? '', user?.passwordHash ?? (await this.dummyHash));
    if (!user?.passwordHash || !valid)
      throw new UnauthorizedException('Current password is invalid');
    return user;
  }
}
