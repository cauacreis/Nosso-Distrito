import { timingSafeEqual } from 'node:crypto';

export function verifyAdminPin(request: Request): boolean {
  const provided = request.headers.get('x-admin-pin')?.trim() || '';
  const expected = (process.env.ADMIN_PIN || '2026').trim();

  if (!provided || provided.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}
