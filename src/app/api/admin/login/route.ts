import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  clearAdminSession,
  issueAdminSession,
  logAdminRejection,
  verifyAdminPinValue,
} from '@/lib/admin-auth';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';

const LoginSchema = z.object({
  pin: z.string().trim().min(1, 'Informe o PIN de acesso').max(128),
});

export async function POST(request: Request) {
  const rl = await checkRateLimit(request, {
    keyPrefix: 'admin-login',
    limit: 10,
    windowSeconds: 15 * 60,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSeconds);
  }

  try {
    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);

    if (!parsed.success) {
      logAdminRejection(request, 'missing_pin');
      return NextResponse.json({ error: 'PIN administrativo inválido' }, { status: 401 });
    }

    if (!verifyAdminPinValue(parsed.data.pin)) {
      logAdminRejection(request, 'invalid_pin');
      return NextResponse.json({ error: 'PIN administrativo inválido' }, { status: 401 });
    }

    const response = NextResponse.json({ ok: true });
    issueAdminSession(response);
    return response;
  } catch {
    logAdminRejection(request, 'malformed_request');
    return NextResponse.json({ error: 'Requisição inválida' }, { status: 400 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  clearAdminSession(response);
  return response;
}
