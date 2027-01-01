import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Principal } from '@retcon/contracts';
import { PrincipalResolver } from '@retcon/platform';
import jwt from 'jsonwebtoken';
import { DataSource, IsNull, MoreThan, Not } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import type { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AuthSession } from './entities/auth-session.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { publicUser } from '../../shared/utils/user-response';

export interface SessionMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionsService extends PrincipalResolver {
  public constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly usersService: UsersService,
    @InjectRepository(AuthSession) private readonly sessionsRepo: Repository<AuthSession>,
    @InjectRepository(RefreshToken) private readonly refreshTokensRepo: Repository<RefreshToken>,
  ) {
    super();
  }

  public async createSession(
    tx: EntityManager,
    user: User,
    meta?: SessionMeta,
    browserOnly = false,
  ) {
    if (!user.active || !user.organization?.active)
      throw new UnauthorizedException('Organization is inactive');
    if (user.emailConfirmationRequired && !user.emailVerifiedAt) {
      throw new UnauthorizedException('Email confirmation required');
    }
    const sessionId = randomUUID();
    const refreshLifetimeMs =
      this.config.getOrThrow<number>('auth.refreshTokenTtlDays') * 86_400_000;
    const lifetimeMs = browserOnly
      ? Math.min(refreshLifetimeMs, this.config.getOrThrow<number>('session.maxAgeMs'))
      : refreshLifetimeMs;
    const expiresAt = new Date(Date.now() + lifetimeMs);
    await tx.getRepository(AuthSession).insert({
      id: sessionId,
      userId: user.id,
      expiresAt,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    });
    return {
      sessionId,
      response: browserOnly
        ? { user: publicUser(user) }
        : await this.issueTokens(tx, user, sessionId),
    };
  }

  private async issueTokens(tx: EntityManager, user: User, sessionId: string) {
    const refreshToken = randomBytes(48).toString('hex');
    await tx.getRepository(RefreshToken).insert({ tokenHash: tokenHash(refreshToken), sessionId });
    const accessToken = jwt.sign(
      { tenantId: user.tenantId, role: user.role, sid: sessionId },
      this.config.getOrThrow<string>('jwt.privateKey'),
      {
        algorithm: 'RS256',
        subject: user.id,
        issuer: this.config.getOrThrow<string>('jwt.issuer'),
        audience: this.config.getOrThrow<string>('jwt.audience'),
        expiresIn: this.config.getOrThrow<number>('jwt.accessTokenTtlSeconds'),
      },
    );
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.getOrThrow<number>('jwt.accessTokenTtlSeconds'),
      user: publicUser(user),
    };
  }

  public async refresh(token: string) {
    const result = await this.db.transaction(async (tx) => {
      const tokens = tx.getRepository(RefreshToken);
      const knownToken = await tokens.findOneBy({ tokenHash: tokenHash(token) });
      if (!knownToken) return null;

      const sessions = tx.getRepository(AuthSession);
      // Lock the family first; reread the token after competing rotations commit.
      const session = await sessions.findOne({
        where: { id: knownToken.sessionId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) return null;

      const currentToken = await tokens.findOneByOrFail({ tokenHash: knownToken.tokenHash });
      if (currentToken.consumedAt) {
        await sessions.update({ id: session.id }, { revokedAt: new Date() });
        return null;
      }

      const user = await this.usersService.findActiveById(session.userId, tx);
      if (!user?.organization?.active || (user.emailConfirmationRequired && !user.emailVerifiedAt))
        return null;

      await tokens.update({ tokenHash: currentToken.tokenHash }, { consumedAt: new Date() });
      return this.issueTokens(tx, user, session.id);
    });

    if (!result) throw new UnauthorizedException('Invalid refresh token or session');
    return result;
  }

  public async logout(token: string) {
    const refreshToken = await this.refreshTokensRepo.findOneBy({ tokenHash: tokenHash(token) });
    if (!refreshToken) return null;
    await this.revoke(refreshToken.sessionId);
    return refreshToken.sessionId;
  }

  public async revoke(sessionId: string) {
    await this.sessionsRepo.update(
      { id: sessionId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  public async revokeUser(userId: string, tx: EntityManager, exceptSessionId?: string) {
    await tx
      .getRepository(AuthSession)
      .update(
        { userId, revokedAt: IsNull(), ...(exceptSessionId ? { id: Not(exceptSessionId) } : {}) },
        { revokedAt: new Date() },
      );
  }

  public override async resolve(sessionId: string, tx?: EntityManager): Promise<Principal | null> {
    const repository = tx?.getRepository(AuthSession) ?? this.sessionsRepo;
    const session = await repository.findOne({
      where: { id: sessionId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      relations: { user: { organization: true } },
    });
    const user = session?.user;
    if (
      !user?.active ||
      !user.organization?.active ||
      (user.emailConfirmationRequired && !user.emailVerifiedAt)
    ) {
      return null;
    }
    return { sub: user.id, tenantId: user.tenantId, role: user.role, sid: sessionId };
  }

  public async logoutAll(actor: Principal) {
    await this.sessionsRepo.update(
      { userId: actor.sub, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  public async listSessions(actor: Principal) {
    const sessions = await this.sessionsRepo.find({
      where: {
        userId: actor.sub,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });

    return sessions.map((session) => ({
      id: session.id,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      current: session.id === actor.sid,
    }));
  }

  public async revokeSession(actor: Principal, sessionId: string) {
    const session = await this.sessionsRepo.findOneBy({ id: sessionId, userId: actor.sub });
    if (!session) throw new NotFoundException('Session not found');
    await this.revoke(session.id);
  }
}
