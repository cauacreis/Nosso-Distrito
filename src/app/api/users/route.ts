import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { PUBLIC_USER_SELECT } from '@/lib/match-service';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import { extractOptionalAccessPin, isMissingMigrationError } from '@/lib/user-access';
import { isUserSessionConfigured, issueUserSession } from '@/lib/user-session';
import { validateProfilePayload } from '@/lib/validation';

export async function POST(request: Request) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  // Venue-Wi-Fi friendly ceiling: allows simultaneous auditorium registrations behind 1 NAT IP
  const rl = await checkRateLimit(request, {
    keyPrefix: 'users-create',
    limit: 600,
    windowSeconds: 10 * 60,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSeconds);
  }

  if (!isUserSessionConfigured()) {
    return NextResponse.json(
      { error: 'Configuração de sessão indisponível no servidor.' },
      { status: 500 }
    );
  }

  const startedAt = performance.now();

  const parsedBody = await parseJsonBodyWithLimit(request);
  if (!parsedBody.ok) {
    metric('nosso_distrito.user_registered', 1, { outcome: 'error' });
    return parsedBody.response;
  }
  const body = parsedBody.data;

  try {
    const validated = validateProfilePayload(body);

    if (!validated.ok) {
      metric('nosso_distrito.user_registered', 1, { outcome: 'validation_error' });
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const pinResult = extractOptionalAccessPin(body);
    if (!pinResult.ok) {
      metric('nosso_distrito.user_registered', 1, { outcome: 'validation_error' });
      return NextResponse.json({ error: pinResult.error }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    let hasAccessPin = Boolean(pinResult.pinHash);
    let { data, error } = await supabase
      .from('users')
      .insert({
        ...validated.data,
        ...(pinResult.pinHash ? { access_pin_hash: pinResult.pinHash } : {}),
        is_demo: false,
      })
      .select(PUBLIC_USER_SELECT)
      .single();

    if (error && pinResult.pinHash && isMissingMigrationError(error)) {
      hasAccessPin = false;
      ({ data, error } = await supabase
        .from('users')
        .insert({
          ...validated.data,
          is_demo: false,
        })
        .select(PUBLIC_USER_SELECT)
        .single());
    }

    if (error || !data) {
      metric('nosso_distrito.user_registered', 1, { outcome: 'error' });
      return NextResponse.json(
        { error: 'Não foi possível salvar seu cadastro. Tente novamente.' },
        { status: 500 }
      );
    }

    metric('nosso_distrito.user_registered', 1, { outcome: 'success' });
    metric('nosso_distrito.user_register_duration_ms', Math.round(performance.now() - startedAt));

    const response = NextResponse.json({ user: data, hasAccessPin }, { status: 201 });
    issueUserSession(response, data.id);
    return response;
  } catch {
    metric('nosso_distrito.user_registered', 1, { outcome: 'error' });
    return NextResponse.json(
      { error: 'Erro interno ao cadastrar participante. Tente novamente.' },
      { status: 500 }
    );
  }
}
