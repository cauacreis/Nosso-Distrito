import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { verifyUserSession } from '@/lib/user-session';
import { ConnectionInputSchema } from '@/lib/validation';

export async function POST(request: Request) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'connections-ip',
    limit: 600,
    windowSeconds: 10 * 60,
  });
  if (!ipRl.allowed) {
    return rateLimitExceededResponse(ipRl.retryAfterSeconds);
  }

  const parsedBody = await parseJsonBodyWithLimit(request, 4096);
  if (!parsedBody.ok) {
    metric('nosso_distrito.connection_saved', 1, { status: 'unknown', outcome: 'error' });
    return parsedBody.response;
  }
  const body = parsedBody.data;

  try {
    const parsed = ConnectionInputSchema.safeParse(body);

    if (!parsed.success) {
      metric('nosso_distrito.connection_saved', 1, { status: 'invalid', outcome: 'validation_error' });
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (!verifyUserSession(request, input.from_user_id)) {
      return NextResponse.json({ error: 'Sessão inválida ou expirada' }, { status: 403 });
    }

    const userRl = await checkRateLimit(request, {
      keyPrefix: 'connections-user',
      limit: 60,
      windowSeconds: 10 * 60,
      identifier: input.from_user_id,
    });
    if (!userRl.allowed) {
      return rateLimitExceededResponse(userRl.retryAfterSeconds);
    }

    if (input.from_user_id === input.to_user_id) {
      return NextResponse.json(
        { error: 'Não é possível registrar conexão consigo mesmo' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // Preserve explicit feedback ('useful' / 'pending') if user taps "Iniciar conversa" again
    if (input.status === 'initiated') {
      const { data: existing } = await supabase
        .from('connections')
        .select('id, from_user_id, to_user_id, category, status, is_useful, feedback_comment, created_at, updated_at')
        .eq('from_user_id', input.from_user_id)
        .eq('to_user_id', input.to_user_id)
        .maybeSingle();

      if (existing && existing.status !== 'initiated') {
        metric('nosso_distrito.connection_saved', 1, { status: 'initiated', outcome: 'preserved' });
        return NextResponse.json({ connection: existing });
      }
    }

    const normalizedComment = input.feedback_comment?.trim() || null;
    const isUseful = input.status === 'useful' ? true : input.status === 'pending' ? false : input.is_useful;

    const { data, error } = await supabase
      .from('connections')
      .upsert(
        {
          from_user_id: input.from_user_id,
          to_user_id: input.to_user_id,
          category: input.category,
          status: input.status,
          is_useful: isUseful,
          feedback_comment: normalizedComment,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'from_user_id,to_user_id' }
      )
      .select('id, from_user_id, to_user_id, category, status, is_useful, feedback_comment, created_at, updated_at')
      .single();

    if (error || !data) {
      metric('nosso_distrito.connection_saved', 1, { status: input.status, outcome: 'error' });
      if (error?.code === '23503') {
        return NextResponse.json(
          { error: 'Participante de origem ou destino não encontrado' },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { error: 'Erro ao salvar registro de conexão' },
        { status: 500 }
      );
    }

    metric('nosso_distrito.connection_saved', 1, { status: input.status, outcome: 'success' });
    return NextResponse.json({ connection: data });
  } catch {
    metric('nosso_distrito.connection_saved', 1, { status: 'unknown', outcome: 'error' });
    return NextResponse.json({ error: 'Erro ao salvar registro de conexão' }, { status: 500 });
  }
}
