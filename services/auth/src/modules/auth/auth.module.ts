import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccessGuard, PrincipalResolver, RolesGuard } from '@retcon/platform';
import {
  ModerationController,
  ModeratorLoginController,
} from '../moderation/moderation.controller';
import { ModerationService } from '../moderation/moderation.service';
import { ModeratorSessionsService } from '../moderation/moderator-sessions.service';
import { ModeratorGuard } from '../moderation/moderator.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { BrowserSessionService } from './browser-session.service';
import { ChallengesService } from './challenges.service';
import { EmailConfirmationController } from './email-confirmation/email-confirmation.controller';
import { EmailConfirmationService } from './email-confirmation/email-confirmation.service';
import { AuthChallenge } from './entities/auth-challenge.entity';
import { AuthSession } from './entities/auth-session.entity';
import { OAuthAccount } from './entities/oauth-account.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { AuthProviderGuard } from './guards/provider.guard';
import { RecaptchaGuard } from './guards/recaptcha.guard';
import { MailService } from './mail/mail.service';
import { PasswordRecoveryController } from './password-recovery/password-recovery.controller';
import { PasswordRecoveryService } from './password-recovery/password-recovery.service';
import { GoogleProvider } from './provider/google.provider';
import { ProviderController } from './provider/provider.controller';
import { ProviderService } from './provider/provider.service';
import { RegistrationService } from './registration.service';
import { SessionsService } from './sessions.service';
import { TwoFactorAuthController } from './two-factor-auth/two-factor-auth.controller';
import { TwoFactorAuthService } from './two-factor-auth/two-factor-auth.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuthSession, RefreshToken, AuthChallenge, OAuthAccount]),
    OrganizationsModule,
    UsersModule,
  ],
  controllers: [
    AuthController,
    ModeratorLoginController,
    ModerationController,
    EmailConfirmationController,
    PasswordRecoveryController,
    ProviderController,
    TwoFactorAuthController,
  ],
  providers: [
    AuthService,
    RegistrationService,
    ModerationService,
    ModeratorSessionsService,
    ModeratorGuard,
    SessionsService,
    BrowserSessionService,
    ChallengesService,
    MailService,
    EmailConfirmationService,
    PasswordRecoveryService,
    TwoFactorAuthService,
    GoogleProvider,
    ProviderService,
    AuthProviderGuard,
    RecaptchaGuard,
    { provide: PrincipalResolver, useExisting: SessionsService },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
