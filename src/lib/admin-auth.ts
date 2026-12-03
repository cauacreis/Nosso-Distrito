import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { verifySameOrigin } from '@/lib/request-security';

const ADMIN_COOKIE_NAME = 'nd_admin_session';
const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60;

interface AdminSessionPayload {
  role: 'admin';
  exp: number;
}

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function getExpectedAdminPin(): string | null {
  const pin = process.env.ADMIN_PIN?.trim();
  return pin ? pin : null;
}

function getAdminSigningKey(): Buffer | null {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() || getExpectedAdminPin();
  return secret ? sha256Digest(`admin-session:${secret}`) : null;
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

export function logAdminRejection(request: Request, reason: string): void {
  let path = '/api/admin';
  try {
    path = new URL(request.url).pathname;
  } catch {
    // fallback path
  }
  console.warn(
    JSON.stringify({
      event: 'admin_pin_rejected',
      reason,
      path,
      timestamp: new Date().toISOString(),
    })
  );
}

export function verifyAdminPinValue(providedPin: string): boolean {
  const expected = getExpectedAdminPin();
  const provided = providedPin.trim();
  if (!expected || !provided) {
    return false;
  }

  return timingSafeEqual(sha256Digest(provided), sha256Digest(expected));
}

export function issueAdminSession(response: NextResponse): void {
  const key = getAdminSigningKey();
  if (!key) {
    throw new Error('Missing ADMIN_PIN server configuration.');
  }

  const payload: AdminSessionPayload = {
    role: 'admin',
    exp: Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', key).update(payloadB64).digest('base64url');

  response.cookies.set(ADMIN_COOKIE_NAME, `${payloadB64}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export function clearAdminSession(response: NextResponse): void {
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function verifyAdminSession(request: Request): boolean {
  const key = getAdminSigningKey();
  if (!key) {
    return false;
  }

  const token = parseCookieValue(request.headers.get('cookie'), ADMIN_COOKIE_NAME);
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

  const expectedSig = createHmac('sha256', key).update(payloadB64).digest('base64url');
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<AdminSessionPayload>;
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export async function requireAdminSession(
  request: Request,
  options: { keyPrefix: string; limit: number; windowSeconds: number }
): Promise<NextResponse | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const originErr = verifySameOrigin(request);
    if (originErr) {
      return originErr;
    }
  }

  const rl = await checkRateLimit(request, options);
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSeconds);
  }
  if (!verifyAdminSession(request)) {
    logAdminRejection(request, 'invalid_session');
    return NextResponse.json({ error: 'Sessão administrativa inválida' }, { status: 401 });
  }
  return null;
}
