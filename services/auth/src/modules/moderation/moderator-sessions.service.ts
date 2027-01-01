import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { compare, hash } from 'bcrypt';
import { DataSource } from 'typeorm';
import type { CredentialsDto } from '../../shared/dto/credentials.dto';

export interface ModeratorSession {
  id: string;
  email: string;
  tokenHash: string;
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class ModeratorSessionsService {
  private readonly dummy: Promise<string>;
  public constructor(
    private readonly db: DataSource,
    config: ConfigService,
  ) {
    this.dummy = hash(
      randomBytes(32).toString('hex'),
      config.getOrThrow<number>('auth.bcryptSaltRounds'),
    );
  }

  public async login(input: CredentialsDto) {
    const [record] = await this.db.query<{ id: string; passwordHash: string }[]>(
      'SELECT id,password_hash AS "passwordHash" FROM platform_moderators WHERE active AND email=$1',
      [input.email],
    );
    const valid = await compare(input.password, record?.passwordHash ?? (await this.dummy));
    if (!record || !valid) throw new UnauthorizedException('Invalid credentials');
    const token = 'mod_' + randomBytes(32).toString('base64url');
    return this.db.transaction(async (tx) => {
      // Serialize issuance with credential rotation and disabling by the platform operator.
      const [current] = await tx.query<{ id: string }[]>(
        'SELECT id FROM platform_moderators WHERE id=$1 AND active AND password_hash=$2 FOR UPDATE',
        [record.id, record.passwordHash],
      );
      if (!current) throw new UnauthorizedException('Invalid credentials');
      await tx.query('DELETE FROM moderator_sessions WHERE moderator_id=$1 AND expires_at<=now()', [
        record.id,
      ]);
      await tx.query(
        "INSERT INTO moderator_sessions(token_hash,moderator_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",
        [digest(token), record.id],
      );
      return { accessToken: token, tokenType: 'Bearer', expiresIn: 3600, role: 'MODERATOR' };
    });
  }

  public async resolve(header?: string): Promise<ModeratorSession> {
    const token = /^Bearer (mod_[a-zA-Z0-9_-]{43})$/i.exec(header ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Moderator credentials required');
    const tokenHash = digest(token);
    const [actor] = await this.db.query<{ id: string; email: string }[]>(
      `
        SELECT m.id,m.email FROM moderator_sessions s JOIN platform_moderators m ON m.id=s.moderator_id
          WHERE s.token_hash=$1 AND s.expires_at>now() AND m.active
      `,
      [tokenHash],
    );
    if (!actor) throw new UnauthorizedException('Moderator session expired');
    return { ...actor, tokenHash };
  }

  public async logout(actor: ModeratorSession) {
    await this.db.query('DELETE FROM moderator_sessions WHERE token_hash=$1', [actor.tokenHash]);
  }
}
