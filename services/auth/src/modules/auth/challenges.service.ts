import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, MoreThan } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AuthChallenge } from './entities/auth-challenge.entity';
import type { AuthChallengeType } from './entities/auth-challenge.entity';
import { MailService } from './mail/mail.service';

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class ChallengesService {
  public constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly users: UsersService,
    private readonly mail: MailService,
  ) {}

  public async send(user: User, type: AuthChallengeType, email = user.email) {
    this.mail.requireConfigured();
    const otp = type.startsWith('MFA_');
    const token = otp
      ? randomInt(1_000_000).toString().padStart(6, '0')
      : randomBytes(32).toString('hex');
    const hash = otp ? this.codeHash(user.id, type, token) : tokenHash(token);
    const key = { userId: user.id, type };

    const issued = await this.db.transaction(async (tx) => {
      const current =
        type === 'EMAIL_VERIFICATION'
          ? await this.users.findForVerification(user.id, tx)
          : await this.users.findActiveForAuth(user.id, tx);
      if (!current || current.securityVersion !== user.securityVersion) return false;

      const repo = tx.getRepository(AuthChallenge);
      const existing = await repo.findOneBy(key);
      const now = new Date();
      if (existing && existing.expiresAt > now) {
        if (otp || now.getTime() - existing.issuedAt.getTime() < 60_000) return false;
      }
      const ttl = otp ? 10 : type === 'PASSWORD_RESET' ? 30 : 60;
      await repo.upsert(
        {
          ...key,
          tokenHash: hash,
          email,
          issuedAt: now,
          expiresAt: new Date(now.getTime() + ttl * 60_000),
          attempts: 0,
        },
        ['userId', 'type'],
      );
      return true;
    });
    if (!issued) return;

    try {
      await this.mail.send(type, email, token);
    } catch (error) {
      await this.db.getRepository(AuthChallenge).delete({ ...key, tokenHash: hash });
      throw error;
    }
  }

  public async sendPrivate(user: User, type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET') {
    try {
      await this.send(user, type);
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
    }
  }

  public async redeem(
    type: 'EMAIL_VERIFICATION' | 'EMAIL_CHANGE' | 'PASSWORD_RESET',
    token: string,
    action: (user: User, challenge: AuthChallenge, tx: EntityManager) => Promise<void>,
  ) {
    const hash = tokenHash(token);
    await this.db.transaction(async (tx) => {
      const repo = tx.getRepository(AuthChallenge);
      const where = { type, tokenHash: hash, expiresAt: MoreThan(new Date()) };
      const challenge = await repo.findOneBy(where);
      const user =
        challenge &&
        (type === 'EMAIL_VERIFICATION'
          ? await this.users.findForVerification(challenge.userId, tx)
          : await this.users.findActiveForAuth(challenge.userId, tx));
      if (!user || (type !== 'EMAIL_CHANGE' && user.email !== challenge.email)) {
        throw new BadRequestException('Invalid or expired email token');
      }
      const consumed = await repo.delete({
        ...where,
        expiresAt: MoreThan(new Date()),
        userId: user.id,
      });
      if (consumed.affected !== 1) throw new BadRequestException('Invalid or expired email token');
      await action(user, challenge, tx);
    });
  }

  public async consumeCode(tx: EntityManager, user: User, type: AuthChallengeType, code: string) {
    const repo = tx.getRepository(AuthChallenge);
    const key = { userId: user.id, type };
    const entry = await repo.findOne({
      where: key,
      select: { tokenHash: true, expiresAt: true, attempts: true, email: true },
    });
    if (
      !entry ||
      entry.expiresAt.getTime() <= Date.now() ||
      entry.attempts >= 5 ||
      entry.email !== user.email
    ) {
      return false;
    }
    const expected = Buffer.from(entry.tokenHash, 'hex');
    const received = Buffer.from(this.codeHash(user.id, type, code), 'hex');
    if (!timingSafeEqual(expected, received)) {
      await repo.increment(key, 'attempts', 1);
      return false;
    }
    await repo.delete(key);
    return true;
  }

  private codeHash(userId: string, type: AuthChallengeType, code: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('session.secret'))
      .update(`${userId}:${type}:${code}`)
      .digest('hex');
  }
}
