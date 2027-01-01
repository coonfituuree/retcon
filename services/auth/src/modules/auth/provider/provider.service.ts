import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Principal } from '@retcon/contracts';
import { RedisService } from '@retcon/platform';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { AuthFeatures } from '../../../config/auth-features.config';
import { RegistrationService } from '../registration.service';
import type { CompanyDto } from '../dto/company.dto';
import { underReview } from '../../organizations/company';
import { UsersService } from '../../users/users.service';
import { BrowserSessionService } from '../browser-session.service';
import { EmailConfirmationService } from '../email-confirmation/email-confirmation.service';
import { OAuthAccount } from '../entities/oauth-account.entity';
import { SessionsService } from '../sessions.service';
import type { SessionMeta } from '../sessions.service';
import { TwoFactorAuthService } from '../two-factor-auth/two-factor-auth.service';
import { GoogleProvider } from './google.provider';
import type { GoogleProfile } from './google.provider';

interface OAuthState {
  verifier: string;
  company?: CompanyDto;
  link?: { userId: string; sessionId: string; securityVersion: number };
}

@Injectable()
export class ProviderService {
  public constructor(
    private readonly config: ConfigService,
    private readonly db: DataSource,
    private readonly redis: RedisService,
    private readonly google: GoogleProvider,
    private readonly browser: BrowserSessionService,
    private readonly users: UsersService,
    private readonly registration: RegistrationService,
    private readonly sessions: SessionsService,
    private readonly email: EmailConfirmationService,
    private readonly twoFactor: TwoFactorAuthService,
  ) {}

  public startRegistration(request: Request, company: CompanyDto) {
    if (request.get('origin') !== undefined) this.browser.assertOrigin(request);
    this.registration.requireOpen();
    return this.connect(request, undefined, company);
  }

  public async connect(request: Request, actor?: Principal, company?: CompanyDto) {
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const data: OAuthState = { verifier, company };
    if (actor) {
      const user = await this.users.findActiveById(actor.sub);
      if (!user?.organization?.active) throw new UnauthorizedException('User is no longer active');
      data.link = {
        userId: actor.sub,
        sessionId: actor.sid,
        securityVersion: user.securityVersion,
      };
    }
    const binding = await this.browser.oauthBinding(request);
    try {
      await this.redis.client.set(this.key(binding, state), JSON.stringify(data), {
        expiration: { type: 'EX', value: 600 },
      });
    } catch {
      throw new ServiceUnavailableException('Could not start Google authorization');
    }
    return { url: this.google.getAuthorizationUrl(state, verifier) };
  }

  public async callback(request: Request, meta: SessionMeta) {
    const { state, code, error } = request.query;
    const data = await this.consumeState(request.session.oauthBinding, state);
    if (error === 'access_denied') return this.redirect('cancelled');
    if (typeof code !== 'string' || code.length < 1 || code.length > 2048) {
      throw new BadRequestException('Google authorization code required');
    }
    const profile = await this.google.findUserByCode(code, data.verifier);
    if (data.link) {
      await this.link(data.link, profile);
      return this.redirect('linked');
    }
    const result = await this.db.transaction(async (tx) => {
      const identity = await this.resolveIdentity(tx, profile, data.company);
      if (identity.kind !== 'active') return identity;
      const user = identity.user;
      if (user.emailConfirmationRequired && !user.emailVerifiedAt)
        return { kind: 'email' as const, user };
      if (user.twoFactorEnabled) return { kind: 'mfa' as const, user };
      return {
        kind: 'session' as const,
        ...(await this.sessions.createSession(tx, user, meta, true)),
      };
    });

    if (result.kind === 'register') return this.redirect('registrationRequired');
    if (result.kind === 'review') {
      if (result.user.emailConfirmationRequired && !result.user.emailVerifiedAt) {
        await this.email.sendVerification(result.user);
        return this.redirect('verificationRequired');
      }
      return this.redirect('pendingReview');
    }
    if (result.kind === 'inactive') return this.redirect('organizationInactive');
    if (result.kind === 'email') {
      await this.email.sendVerification(result.user);
      return this.redirect('verificationRequired');
    }
    if (result.kind === 'mfa') {
      const user = result.user;
      await this.twoFactor.requestLogin(user);
      request.session.oauthPending = {
        userId: user.id,
        securityVersion: user.securityVersion,
        expiresAt: Date.now() + 600_000,
      };
      await this.browser.save(request);
      return this.redirect('twoFactorRequired');
    }

    await this.browser.establish(request, result.sessionId);
    return this.redirect('signedIn');
  }

  public async complete(request: Request, code: string, meta: SessionMeta) {
    this.browser.assertOrigin(request);
    const pending = request.session.oauthPending;
    if (!pending || pending.expiresAt <= Date.now()) {
      throw new UnauthorizedException('Google sign-in challenge expired');
    }
    const result = await this.db.transaction(async (tx) => {
      const user = await this.users.findActiveForAuth(pending.userId, tx);
      if (!user?.twoFactorEnabled || user.securityVersion !== pending.securityVersion) return null;
      if (!(await this.twoFactor.verifyLogin(user, code, tx))) return null;
      return this.sessions.createSession(tx, user, meta, true);
    });
    if (!result) throw new UnauthorizedException('Invalid or expired two-factor code');
    await this.browser.establish(request, result.sessionId);
    return result.response;
  }

  private key(binding: string, state: string) {
    return `${this.config.getOrThrow<string>('session.prefix')}oauth:google:${binding}:${state}`;
  }

  private async consumeState(binding: string | undefined, state: unknown) {
    if (!binding || typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state)) {
      throw new BadRequestException('Invalid or expired OAuth state');
    }
    let stored: string | null;
    try {
      stored = await this.redis.client.getDel(this.key(binding, state));
    } catch {
      throw new ServiceUnavailableException('Could not validate Google authorization');
    }
    if (!stored) throw new BadRequestException('Invalid or expired OAuth state');
    return JSON.parse(stored) as OAuthState;
  }

  private async resolveIdentity(tx: EntityManager, profile: GoogleProfile, company?: CompanyDto) {
    const accounts = tx.getRepository(OAuthAccount);
    const account = await accounts.findOneBy({ provider: 'google', subject: profile.subject });
    if (account) {
      const linked = await this.users.findActiveById(account.userId, tx);
      if (!linked?.organization) throw new UnauthorizedException('Linked account is inactive');
      if (underReview(linked.organization.reviewStatus))
        return { kind: 'review' as const, user: linked };
      if (!linked.organization.active) return { kind: 'inactive' as const };
      const user = await this.users.findActiveForAuth(account.userId, tx);
      if (!user) throw new UnauthorizedException('Linked account is inactive');
      return { kind: 'active' as const, user };
    }
    this.registration.requireOpen();
    if (await this.users.findByEmailForAuth(profile.email, tx)) {
      throw new ConflictException('Sign in to the existing account before linking Google');
    }

    if (!company) return { kind: 'register' as const };
    const smtp = this.config.getOrThrow<AuthFeatures>('authFeatures').smtp;
    if (!profile.authoritativeEmail && !smtp) {
      throw new BadRequestException('Email confirmation is required for this Google account');
    }
    const user = await this.registration.submit(tx, company, {
      email: profile.email,
      passwordHash: null,
      picture: profile.picture,
      emailVerifiedAt: profile.authoritativeEmail ? new Date() : null,
      emailConfirmationRequired: !profile.authoritativeEmail,
    });
    await accounts.insert({ provider: 'google', subject: profile.subject, userId: user.id });
    return { kind: 'review' as const, user };
  }

  private async link(link: NonNullable<OAuthState['link']>, profile: GoogleProfile) {
    await this.db.transaction(async (tx) => {
      const user = await this.users.findActiveForAuth(link.userId, tx);
      const actor = user && (await this.sessions.resolve(link.sessionId, tx));
      if (!user || user.securityVersion !== link.securityVersion || actor?.sub !== user.id) {
        throw new UnauthorizedException('Sign-in expired before linking Google');
      }
      const accounts = tx.getRepository(OAuthAccount);
      const key = { provider: 'google', subject: profile.subject } as const;
      const current = await accounts.findOneBy(key);
      if (current?.userId === user.id) return;
      if (current || (await accounts.existsBy({ provider: 'google', userId: user.id }))) {
        throw new ConflictException('This Google identity or user is already linked');
      }
      await accounts.insert({ ...key, userId: user.id });
    });
  }

  private redirect(
    status:
      | 'registrationRequired'
      | 'pendingReview'
      | 'organizationInactive'
      | 'cancelled'
      | 'linked'
      | 'verificationRequired'
      | 'twoFactorRequired'
      | 'signedIn',
  ) {
    const frontend = this.config.getOrThrow<AuthFeatures>('authFeatures').frontendUrl;
    const url = new URL('/auth/oauth', frontend);
    url.searchParams.set('status', status);
    return url.href;
  }
}
