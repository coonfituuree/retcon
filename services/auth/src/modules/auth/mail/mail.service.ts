import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { AuthFeatures } from '../../../config/auth-features.config';
import type { AuthChallengeType } from '../entities/auth-challenge.entity';

const links: Partial<Record<AuthChallengeType, string>> = {
  EMAIL_VERIFICATION: '/auth/confirm-email',
  EMAIL_CHANGE: '/auth/confirm-email-change',
  PASSWORD_RESET: '/auth/reset-password',
};

const subjects: Record<AuthChallengeType, string> = {
  EMAIL_VERIFICATION: 'Confirm your email',
  EMAIL_CHANGE: 'Confirm your new email',
  PASSWORD_RESET: 'Reset your password',
  MFA_LOGIN: 'Your sign-in code',
  MFA_ENABLE: 'Confirm enabling two-factor authentication',
  MFA_DISABLE: 'Confirm disabling two-factor authentication',
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly smtp: AuthFeatures['smtp'];
  private readonly frontendUrl: string;
  private readonly transport?: Transporter;

  public constructor(config: ConfigService) {
    const features = config.getOrThrow<AuthFeatures>('authFeatures');
    this.smtp = features.smtp;
    this.frontendUrl = features.frontendUrl;
    if (this.smtp) {
      this.transport = createTransport({
        host: this.smtp.host,
        port: this.smtp.port,
        secure: this.smtp.secure,
        requireTLS: !this.smtp.secure && this.smtp.requireTls,
        auth: this.smtp.login ? { user: this.smtp.login, pass: this.smtp.password } : undefined,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
        dnsTimeout: 5000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    }
  }

  public requireConfigured() {
    if (!this.transport) throw new ServiceUnavailableException('Email delivery is not configured');
  }

  public async send(type: AuthChallengeType, to: string, token: string) {
    if (!this.transport || !this.smtp) {
      throw new ServiceUnavailableException('Email delivery is not configured');
    }

    const subject = subjects[type];
    const path = links[type];
    const action = path ? new URL(path, this.frontendUrl) : undefined;
    if (action) action.hash = new URLSearchParams({ token }).toString();
    const text = action
      ? `${subject} in Retcon:\n\n${action.href}\n\nIf you did not request this, ignore this email.`
      : `${subject} in Retcon: ${token}\n\nThis code expires in 10 minutes. Never share it.`;

    try {
      await this.transport.sendMail({
        from: this.smtp.from,
        to,
        subject: `Retcon — ${subject}`,
        text,
      });
    } catch {
      this.logger.warn(`SMTP delivery failed for ${type}`);
      throw new ServiceUnavailableException('Email delivery is temporarily unavailable');
    }
  }
}
