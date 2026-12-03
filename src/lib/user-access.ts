import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

const SCRYPT_PREFIX = 'scrypt1';
const HANDOFF_TTL_MS = 5 * 60 * 1000;
const HANDOFF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface HandoffTokenPayload {
  uid: string;
  exp: number;
  purpose: 'handoff';
  jti?: string;
}

function getHandoffSigningKey(): Buffer | null {
  const dedicated = process.env.USER_SESSION_SECRET?.trim();
  if (dedicated) {
    return createHash('sha256').update(`nd-handoff-v1:${dedicated}`, 'utf8').digest();
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return createHash('sha256')
      .update(`nd-handoff-supabase-v1:${serviceKey}`, 'utf8')
      .digest();
  }
  return null;
}

export function normalizeAccessPinInput(
  raw: string
): { ok: true; pin: string } | { ok: false; error: string } {
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (cleaned.length < 4) {
    return { ok: false, error: 'O PIN precisa ter pelo menos 4 caracteres' };
  }
  if (cleaned.length > 32) {
    return { ok: false, error: 'O PIN deve ter no máximo 32 caracteres' };
  }
  return { ok: true, pin: cleaned };
}

export function hashAccessPin(pin: string): string {
  const salt = randomBytes(16).toString('base64url');
  const derived = scryptSync(pin, salt, 32).toString('base64url');
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

export function verifyAccessPin(pin: string, storedHash: string | null | undefined): boolean {
  if (!pin || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) {
    return false;
  }
  const [, salt, expectedB64] = parts;
  if (!salt || !expectedB64) return false;

  try {
    const derived = scryptSync(pin, salt, 32);
    const expected = Buffer.from(expectedB64, 'base64url');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateShortHandoffCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += HANDOFF_ALPHABET[randomInt(0, HANDOFF_ALPHABET.length)];
  }
  return code;
}

export function formatHandoffCode(code: string): string {
  const normalized = normalizeHandoffCodeInput(code);
  return normalized.length === 6 ? `${normalized.slice(0, 3)}-${normalized.slice(3)}` : normalized;
}

export function normalizeHandoffCodeInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashHandoffCode(code: string): string {
  const key = getHandoffSigningKey();
  const normalized = normalizeHandoffCodeInput(code);
  if (!key) {
    return createHash('sha256').update(`nd-code:${normalized}`, 'utf8').digest('base64url');
  }
  return createHmac('sha256', key).update(normalized).digest('base64url');
}

export function issueHandoffToken(userId: string, jti?: string): { token: string; expiresAt: string } {
  const key = getHandoffSigningKey();
  if (!key) {
    throw new Error('Missing USER_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY server configuration.');
  }

  const expMs = Date.now() + HANDOFF_TTL_MS;
  const payload: HandoffTokenPayload = {
    uid: userId,
    exp: expMs,
    purpose: 'handoff',
    ...(jti ? { jti } : {}),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', key).update(payloadB64).digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export function verifyHandoffToken(
  token: string
): { ok: true; userId: string; jti?: string } | { ok: false } {
  const key = getHandoffSigningKey();
  if (!key || !token) return { ok: false };

  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false };

  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return { ok: false };

  const expectedSig = createHmac('sha256', key).update(payloadB64).digest('base64url');
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { ok: false };
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<HandoffTokenPayload>;
    if (
      decoded.purpose !== 'handoff' ||
      typeof decoded.uid !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return { ok: false };
    }
    return {
      ok: true,
      userId: decoded.uid,
      jti: typeof decoded.jti === 'string' ? decoded.jti : undefined,
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Checks whether a user already has an access PIN configured, degrading gracefully to false
 * if the database migration hasn't been applied yet.
 */
export async function checkUserHasAccessPin(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('access_pin_hash')
      .eq('id', userId)
      .maybeSingle<{ access_pin_hash: string | null }>();
    if (error || !data) return false;
    return Boolean(data.access_pin_hash);
  } catch {
    return false;
  }
}

export function isMissingMigrationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === '42P01' ||
    Boolean(error.message?.includes('does not exist'))
  );
}

export function extractOptionalAccessPin(
  body: unknown
): { ok: true; pinHash?: string } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || !('access_pin' in body)) {
    return { ok: true };
  }
  const raw = (body as { access_pin?: unknown }).access_pin;
  if (raw === undefined || raw === null) {
    return { ok: true };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Formato inválido para o PIN de acesso' };
  }
  if (!raw.trim()) {
    return { ok: true };
  }
  const normalized = normalizeAccessPinInput(raw);
  if (!normalized.ok) {
    return normalized;
  }
  return { ok: true, pinHash: hashAccessPin(normalized.pin) };
}
