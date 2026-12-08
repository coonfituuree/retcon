import { isEmail } from 'class-validator';

function flag(name: string, fallback: boolean) {
  const setting = process.env[name];
  if (setting === undefined) return fallback;
  if (setting === 'true' || setting === 'false') return setting === 'true';
  throw new Error(`${name} must be true or false`);
}

function httpUrl(name: string, fallback?: string) {
  const value = process.env[name]?.trim() || fallback;
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')
  ) {
    throw new Error(`Invalid URL in ${name}`);
  }
  return url;
}

export function authFeaturesConfig() {
  const emailVerificationRequired = flag('AUTH_REQUIRE_EMAIL_VERIFICATION', false);
  const mailHost = process.env.MAIL_HOST?.trim();
  const mailFrom = process.env.MAIL_FROM?.trim();
  const mailLogin = process.env.MAIL_LOGIN?.trim();
  const mailPassword = process.env.MAIL_PASSWORD;
  const mailSecure = flag('MAIL_SECURE', false);
  const mailRequireTls = flag('MAIL_REQUIRE_TLS', true);
  const mailPort = Number(process.env.MAIL_PORT || (mailSecure ? 465 : 587));
  if (
    (emailVerificationRequired && !mailHost) ||
    (mailHost && (!mailFrom || !isEmail(mailFrom))) ||
    (mailHost && !!mailLogin !== !!mailPassword) ||
    !Number.isInteger(mailPort) ||
    mailPort < 1 ||
    mailPort > 65535
  ) {
    throw new Error('Invalid SMTP configuration');
  }
  if (mailHost && process.env.NODE_ENV === 'production' && !mailSecure && !mailRequireTls) {
    throw new Error('Production SMTP requires TLS');
  }

  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!!googleClientId !== !!googleClientSecret) {
    throw new Error('Google OAuth needs both client ID and client secret');
  }
  const frontend =
    mailHost || googleClientId ? httpUrl('AUTH_FRONTEND_URL', 'http://localhost:3000') : undefined;
  if (frontend && (frontend.pathname !== '/' || frontend.search)) {
    throw new Error('AUTH_FRONTEND_URL must be an origin');
  }
  const publicUrl = googleClientId
    ? httpUrl('AUTH_PUBLIC_URL', 'http://localhost:8080')
    : undefined;
  if (publicUrl && (publicUrl.pathname !== '/' || publicUrl.search)) {
    throw new Error('AUTH_PUBLIC_URL must be an origin');
  }
  if (googleClientId && process.env.SESSION_SAME_SITE === 'strict') {
    throw new Error('Google OAuth requires SESSION_SAME_SITE=lax or none');
  }

  const recaptchaSecret = process.env.GOOGLE_RECAPTCHA_SECRET_KEY?.trim();
  const recaptchaHosts = (process.env.GOOGLE_RECAPTCHA_HOSTNAMES ?? '')
    .split(',')
    .map((hostname) => hostname.trim().toLowerCase())
    .filter(Boolean);
  if (recaptchaSecret && recaptchaHosts.length === 0) {
    throw new Error('reCAPTCHA requires GOOGLE_RECAPTCHA_HOSTNAMES');
  }

  return {
    emailVerificationRequired,
    frontendUrl: frontend?.origin ?? '',
    smtp:
      mailHost && mailFrom
        ? {
            host: mailHost,
            from: mailFrom,
            port: mailPort,
            secure: mailSecure,
            requireTls: mailRequireTls,
            login: mailLogin,
            password: mailPassword,
          }
        : null,
    google:
      googleClientId && googleClientSecret && publicUrl
        ? {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            redirectUri: new URL('/api/v1/auth/oauth/callback/google', publicUrl).href,
          }
        : null,
    recaptcha: recaptchaSecret ? { secret: recaptchaSecret, hosts: recaptchaHosts } : null,
  };
}

export type AuthFeatures = ReturnType<typeof authFeaturesConfig>;
