import type { Request } from 'express';
import type { SessionMeta } from './sessions.service';

export function requestSessionMeta(request: Request): SessionMeta {
  return {
    userAgent: request.get('user-agent')?.slice(0, 512) ?? null,
    ipAddress: request.ip?.slice(0, 64) ?? null,
  };
}
