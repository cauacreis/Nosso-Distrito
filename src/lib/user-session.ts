import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextResponse } from 'next/server';

const USER_COOKIE_NAME = 'nd_user_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

interface UserSessionPayload {
  uid: string;
  exp: number;
}

function getSessionSigningKey(): Buffer | null {
  const dedicated = process.env.USER_SESSION_SECRET?.trim();
  if (dedicated) {
    return createHash('sha256').update(`nd-user-session-v1:${dedicated}`, 'utf8').digest();
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return createHash('sha256')
      .update(`nd-user-session-supabase-v1:${serviceKey}`, 'utf8')
      .digest();
  }
  return null;
}

export function isUserSessionConfigured(): boolean {
  return getSessionSigningKey() !== null;
}

function signPayload(payloadB64: string, key: Buffer): string {
  return createHmac('sha256', key).update(payloadB64).digest('base64url');
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIndex + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function issueUserSession(response: NextResponse, userId: string): void {
  const key = getSessionSigningKey();
  if (!key) {
    throw new Error('Missing USER_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY server configuration.');
  }

  const payload: UserSessionPayload = {
    uid: userId,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, key);
  const token = `${payloadB64}.${sig}`;

  response.cookies.set(USER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearUserSession(response: NextResponse): void {
  response.cookies.set(USER_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function verifyUserSession(request: Request, expectedUserId: string): boolean {
  const key = getSessionSigningKey();
  if (!key || !expectedUserId) {
    return false;
  }

  const token = parseCookieValue(request.headers.get('cookie'), USER_COOKIE_NAME);
  if (!token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return false;
  }

  const expectedSig = signPayload(payloadB64, key);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<UserSessionPayload>;
    if (typeof decoded.uid !== 'string' || typeof decoded.exp !== 'number') {
      return false;
    }
    if (decoded.exp <= Date.now()) {
      return false;
    }
    return decoded.uid === expectedUserId;
  } catch {
    return false;
  }
}
