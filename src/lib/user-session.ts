import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextResponse } from 'next/server';

const USER_COOKIE_NAME = 'nd_user_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

interface UserSessionPayload {
  uid: string;
  exp: number;
}

function getSessionSecret(): string | null {
  const secret = process.env.USER_SESSION_SECRET?.trim();
  return secret ? secret : null;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIndex + 1).trim());
    }
  }
  return null;
}

export function issueUserSession(response: NextResponse, userId: string): void {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error('Missing USER_SESSION_SECRET server configuration.');
  }

  const payload: UserSessionPayload = {
    uid: userId,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  const token = `${payloadB64}.${sig}`;

  response.cookies.set(USER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function verifyUserSession(request: Request, expectedUserId: string): boolean {
  const secret = getSessionSecret();
  if (!secret || !expectedUserId) {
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

  const expectedSig = signPayload(payloadB64, secret);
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
