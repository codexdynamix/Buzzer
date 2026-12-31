import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const ACCOUNT_VIEW_TOKEN_PREFIX = 'buzzer-account-view';
export const ACCOUNT_VIEW_TOKEN_TTL_MS = 15 * 60 * 1000;

export type AccountViewTokenPayload = {
  sessionId: string;
  actorId: string;
  targetId: string;
  issuedAt: number;
  expiresAt: number;
};

export function createAccountViewToken(
  secret: string,
  actorId: string,
  targetId: string,
  now = Date.now(),
  sessionId = randomUUID(),
) {
  if (!secret) throw new Error('Account-view signing key is not configured');
  const payload: AccountViewTokenPayload = {
    sessionId,
    actorId,
    targetId,
    issuedAt: now,
    expiresAt: now + ACCOUNT_VIEW_TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signedValue = `${ACCOUNT_VIEW_TOKEN_PREFIX}.${encodedPayload}`;
  const signature = createHmac('sha256', secret).update(signedValue).digest('base64url');
  return {
    token: `${signedValue}.${signature}`,
    sessionId: payload.sessionId,
    expiresAt: new Date(payload.expiresAt).toISOString(),
    issuedAt: payload.issuedAt,
  };
}

export function verifyAccountViewToken(
  token: string,
  secret: string,
  now = Date.now(),
): AccountViewTokenPayload | null {
  if (!secret) return null;
  const [prefix, encodedPayload, signature, ...rest] = token.split('.');
  if (prefix !== ACCOUNT_VIEW_TOKEN_PREFIX || !encodedPayload || !signature || rest.length) return null;
  const signedValue = `${prefix}.${encodedPayload}`;
  const expectedSignature = createHmac('sha256', secret).update(signedValue).digest('base64url');
  const actualBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expectedSignature);
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as AccountViewTokenPayload;
    if (
      typeof payload.sessionId !== 'string' ||
      typeof payload.actorId !== 'string' ||
      typeof payload.targetId !== 'string' ||
      !Number.isFinite(payload.issuedAt) ||
      !Number.isFinite(payload.expiresAt) ||
      payload.issuedAt > now ||
      payload.expiresAt <= now ||
      payload.expiresAt - payload.issuedAt > ACCOUNT_VIEW_TOKEN_TTL_MS
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
