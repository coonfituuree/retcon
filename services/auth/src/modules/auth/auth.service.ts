import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Principal } from '@retcon/contracts';
import { compare, hash } from 'bcrypt';
import jwt from 'jsonwebtoken';
import { DataSource, IsNull, MoreThan, Not } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { OrganizationsService } from '../organizations/organizations.service';
import type { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { AuthSession } from './entities/auth-session.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { publicUser } from '../../shared/utils/user-response';

export interface SessionMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    @InjectRepository(AuthSession)
    private readonly sessionsRepo: Repository<AuthSession>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokensRepo: Repository<RefreshToken>,
  ) {
    this.dummyHash = hash(
      randomBytes(32).toString('hex'),
      config.getOrThrow<number>('auth.bcryptSaltRounds'),
    );
  }

  async register(input: RegisterDto, meta?: SessionMeta) {
    if (!this.config.getOrThrow<boolean>('auth.registrationEnabled'))
      throw new ForbiddenException('Registration disabled');

    const passwordHash = await this.usersService.hashPassword(input.password);

    return this.db.transaction(async (tx) => {
      const organization = await this.organizationsService.createOrganization(
        input.organizationName,
        tx,
      );
      const user = await this.usersService.createUserRecord(
        {
          tenantId: organization.id,
          email: input.email,
          passwordHash,
          role: 'ADMIN',
        },
        tx,
      );
      return this.createSession(tx, user, meta);
    });
  }

  async login(input: LoginDto, meta?: SessionMeta) {
    const user = await this.usersService.findByEmailForAuth(input.email);
    const valid = await compare(input.password, user?.passwordHash ?? (await this.dummyHash));
    if (!user?.active || !user.organization?.active || !valid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.db.transaction((tx) => this.createSession(tx, user, meta));
  }

  private async createSession(tx: EntityManager, user: User, meta?: SessionMeta) {
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now());
    expiresAt.setUTCDate(
      expiresAt.getUTCDate() + this.config.getOrThrow<number>('auth.refreshTokenTtlDays'),
    );
    await tx.getRepository(AuthSession).insert({
      id: sessionId,
      userId: user.id,
      expiresAt,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    });
    return this.issueTokens(tx, user, sessionId);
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

  async refresh(token: string) {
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
      if (!user || !user.organization?.active) return null;

      await tokens.update({ tokenHash: currentToken.tokenHash }, { consumedAt: new Date() });
      return this.issueTokens(tx, user, session.id);
    });

    if (!result) throw new UnauthorizedException('Invalid refresh token or session');
    return result;
  }

  async logout(token: string) {
    const refreshToken = await this.refreshTokensRepo.findOneBy({ tokenHash: tokenHash(token) });
    if (refreshToken) {
      await this.sessionsRepo.update(
        { id: refreshToken.sessionId, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    }
  }

  async logoutAll(actor: Principal) {
    await this.sessionsRepo.update(
      { userId: actor.sub, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  async listSessions(actor: Principal) {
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

  async revokeSession(actor: Principal, sessionId: string) {
    const session = await this.sessionsRepo.findOneBy({ id: sessionId, userId: actor.sub });
    if (!session) throw new NotFoundException('Session not found');
    if (!session.revokedAt) {
      await this.sessionsRepo.update({ id: session.id }, { revokedAt: new Date() });
    }
  }

  async changePassword(actor: Principal, input: ChangePasswordDto) {
    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }

    const user = await this.usersService.findByIdWithPassword(actor.sub, actor.tenantId);
    const valid = await compare(
      input.currentPassword,
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !valid) {
      throw new UnauthorizedException('Current password is invalid');
    }

    const passwordHash = await this.usersService.hashPassword(input.newPassword);

    await this.db.transaction(async (tx) => {
      await this.usersService.updatePasswordHash(user.id, passwordHash, tx);
      await tx
        .getRepository(AuthSession)
        .update(
          { userId: user.id, id: Not(actor.sid), revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
    });
  }
}
