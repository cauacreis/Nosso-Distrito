import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { verifySameOrigin } from '@/lib/request-security';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import {
  formatHandoffCode,
  generateShortHandoffCode,
  hashHandoffCode,
  isMissingMigrationError,
  issueHandoffToken,
} from '@/lib/user-access';
import { isUserSessionConfigured, verifyUserSession } from '@/lib/user-session';
import { UUID_REGEX } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const HANDOFF_TTL_MS = 5 * 60 * 1000;

export async function POST(request: Request, context: RouteContext) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  if (!isUserSessionConfigured()) {
    return NextResponse.json(
      { error: 'Configuração de sessão indisponível no servidor.' },
      { status: 500 }
    );
  }

  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'users-handoff-ip',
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
    keyPrefix: 'users-handoff-user',
    limit: 20,
    windowSeconds: 10 * 60,
    identifier: id,
  });
  if (!userRl.allowed) {
    return rateLimitExceededResponse(userRl.retryAfterSeconds);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userExists } = await supabase
      .from('users')
      .select('id')
      .eq('id', id)
      .eq('is_demo', false)
      .maybeSingle();

    if (!userExists) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    const rawCode = generateShortHandoffCode();
    const expiresAt = new Date(Date.now() + HANDOFF_TTL_MS).toISOString();

    const { data: inserted, error: insertErr } = await supabase
      .from('user_handoffs')
      .insert({
        user_id: id,
        code_hash: hashHandoffCode(rawCode),
        expires_at: expiresAt,
      })
      .select('id')
      .single<{ id: string }>();

    if (insertErr && !isMissingMigrationError(insertErr)) {
      return NextResponse.json(
        { error: 'Não foi possível gerar o código de acesso agora.' },
        { status: 500 }
      );
    }

    const hasCodeSupport = Boolean(inserted?.id) && !insertErr;
    const signed = issueHandoffToken(id, inserted?.id);

    return NextResponse.json(
      {
        token: signed.token,
        code: hasCodeSupport ? formatHandoffCode(rawCode) : null,
        expiresAt: hasCodeSupport ? expiresAt : signed.expiresAt,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível gerar o código de acesso agora.' },
      { status: 500 }
    );
  }
}
