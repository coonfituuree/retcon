import { WorkspacePrincipal } from '@retcon/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import jwt from 'jsonwebtoken';

interface RpcContext {
  issuer: string;
  audience: string;
  contextTtlSeconds: number;
}

export function signRpcActor(actor: WorkspacePrincipal, key: Buffer, context: RpcContext) {
  return jwt.sign({ tenantId: actor.tenantId, role: actor.role, requestId: actor.requestId }, key, {
    algorithm: 'HS256',
    issuer: context.issuer,
    audience: context.audience,
    subject: actor.sub,
    expiresIn: context.contextTtlSeconds,
  });
}

export function verifyRpcActor(
  values: unknown[],
  key: Buffer,
  context: RpcContext,
): WorkspacePrincipal | null {
  const token = values[0];
  if (values.length !== 1 || typeof token !== 'string' || token.length > 2048) return null;
  try {
    const payload = jwt.verify(token, key, {
      algorithms: ['HS256'],
      issuer: context.issuer,
      audience: context.audience,
      maxAge: context.contextTtlSeconds,
    });
    if (typeof payload === 'string' || !Number.isInteger(payload.exp)) return null;
    const actor = plainToInstance(WorkspacePrincipal, payload);
    return validateSync(actor).length ? null : actor;
  } catch {
    return null;
  }
}
