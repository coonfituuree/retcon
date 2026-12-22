import { createHash } from 'node:crypto';
import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import type { AuthFeatures } from '../../../config/auth-features.config';

export interface GoogleProfile {
  subject: string;
  email: string;
  authoritativeEmail: boolean;
  displayName: string | null;
  picture: string | null;
}

@Injectable()
export class GoogleProvider {
  public constructor(private readonly config: ConfigService) {}

  private settings() {
    const google = this.config.getOrThrow<AuthFeatures>('authFeatures').google;
    if (!google) throw new NotFoundException('OAuth provider is unavailable');
    return google;
  }

  public getAuthorizationUrl(state: string, verifier: string) {
    const { clientId, redirectUri } = this.settings();
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    return url.href;
  }

  public async findUserByCode(code: string, verifier: string): Promise<GoogleProfile> {
    const { clientId, clientSecret, redirectUri } = this.settings();
    const tokens = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    });
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) {
      throw new BadGatewayException('Google returned an invalid token response');
    }

    const profile = await this.request('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const email = typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
    if (
      typeof profile.sub !== 'string' ||
      !profile.sub ||
      profile.sub.length > 255 ||
      email.length > 254 ||
      !isEmail(email) ||
      profile.email_verified !== true
    ) {
      throw new UnauthorizedException('Google did not return a verified email and identity');
    }

    const picture =
      typeof profile.picture === 'string' && profile.picture.length <= 2048
        ? URL.parse(profile.picture)
        : null;
    return {
      subject: profile.sub,
      email,
      authoritativeEmail:
        email.endsWith('@gmail.com') || (typeof profile.hd === 'string' && !!profile.hd),
      displayName:
        typeof profile.name === 'string' ? profile.name.trim().slice(0, 160) || null : null,
      picture: picture?.protocol === 'https:' ? picture.href : null,
    };
  }

  private async request(url: string, options: RequestInit): Promise<Record<string, unknown>> {
    try {
      const response = await fetch(url, {
        ...options,
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      if (response.status === 400 || response.status === 401) {
        throw new UnauthorizedException('Google authorization failed');
      }
      if (!response.ok) throw new Error('Google OAuth request failed');
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Invalid Google OAuth response');
      }
      return data as Record<string, unknown>;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new BadGatewayException('Google OAuth is temporarily unavailable');
    }
  }
}
