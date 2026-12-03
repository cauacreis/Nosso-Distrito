import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import {
  hashAccessPin,
  isMissingMigrationError,
  normalizeAccessPinInput,
} from '@/lib/user-access';
import { verifyUserSession } from '@/lib/user-session';
import { UUID_REGEX } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const PinPayloadSchema = z.object({
  pin: z.string(),
});

export async function POST(request: Request, context: RouteContext) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'users-pin-ip',
    limit: 300,
    windowSeconds: 10 * 60,
  });
  if (!ipRl.allowed) {
    return rateLimitExceededResponse(ipRl.retryAfterSeconds);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Identificador inválido' }, { status: 400 });
  }

  if (!verifyUserSession(request, id)) {
    return NextResponse.json({ error: 'Sessão inválida ou expirada' }, { status: 403 });
  }

  const userRl = await checkRateLimit(request, {
    keyPrefix: 'users-pin-user',
    limit: 15,
    windowSeconds: 10 * 60,
    identifier: id,
  });
  if (!userRl.allowed) {
    return rateLimitExceededResponse(userRl.retryAfterSeconds);
  }

  const parsedBody = await parseJsonBodyWithLimit(request, 2048);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  const parsed = PinPayloadSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Informe um PIN válido' }, { status: 400 });
  }

  const normalized = normalizeAccessPinInput(parsed.data.pin);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.error }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('users')
      .update({
        access_pin_hash: hashAccessPin(normalized.pin),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      if (isMissingMigrationError(error)) {
        return NextResponse.json(
          { error: 'Recurso de PIN aguardando execução da migração no Supabase.' },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: 'Não foi possível salvar seu PIN' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, hasAccessPin: true },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Não foi possível salvar seu PIN' }, { status: 500 });
  }
}
