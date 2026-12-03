import { NextResponse, connection } from 'next/server';
import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { invalidateRealUsersMatchCache, PUBLIC_USER_SELECT } from '@/lib/match-service';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import {
  checkUserHasAccessPin,
  extractOptionalAccessPin,
  isMissingMigrationError,
} from '@/lib/user-access';
import { clearUserSession, verifyUserSession } from '@/lib/user-session';
import { UUID_REGEX, validateProfilePayload } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  await connection();
  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'users-read-ip',
    limit: 600,
    windowSeconds: 5 * 60,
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
    keyPrefix: 'users-read-user',
    limit: 60,
    windowSeconds: 5 * 60,
    identifier: id,
  });
  if (!userRl.allowed) {
    return rateLimitExceededResponse(userRl.retryAfterSeconds);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('users')
      .select(PUBLIC_USER_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Erro ao consultar perfil' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    const hasAccessPin = await checkUserHasAccessPin(supabase, id);

    return NextResponse.json(
      { user: data, hasAccessPin },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Erro ao consultar perfil' }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'users-update-ip',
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
    keyPrefix: 'users-update-user',
    limit: 20,
    windowSeconds: 10 * 60,
    identifier: id,
  });
  if (!userRl.allowed) {
    return rateLimitExceededResponse(userRl.retryAfterSeconds);
  }

  const parsedBody = await parseJsonBodyWithLimit(request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }
  const body = parsedBody.data;

  try {
    const validated = validateProfilePayload(body);

    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const pinResult = extractOptionalAccessPin(body);
    if (!pinResult.ok) {
      return NextResponse.json({ error: pinResult.error }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const baseUpdate = {
      ...validated.data,
      cached_matches: null,
      matches_updated_at: null,
      matches_pool_count: 0,
      updated_at: new Date().toISOString(),
    };

    let { data, error } = await supabase
      .from('users')
      .update({
        ...baseUpdate,
        ...(pinResult.pinHash ? { access_pin_hash: pinResult.pinHash } : {}),
      })
      .eq('id', id)
      .select(PUBLIC_USER_SELECT)
      .maybeSingle();

    if (error && pinResult.pinHash && isMissingMigrationError(error)) {
      ({ data, error } = await supabase
        .from('users')
        .update(baseUpdate)
        .eq('id', id)
        .select(PUBLIC_USER_SELECT)
        .maybeSingle());
    }

    if (error) {
      metric('nosso_distrito.user_updated', 1, { outcome: 'error' });
      return NextResponse.json({ error: 'Não foi possível atualizar seu perfil' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    const hasAccessPin = await checkUserHasAccessPin(supabase, id);
    metric('nosso_distrito.user_updated', 1, { outcome: 'success' });
    return NextResponse.json({ user: data, hasAccessPin });
  } catch {
    metric('nosso_distrito.user_updated', 1, { outcome: 'error' });
    return NextResponse.json({ error: 'Não foi possível atualizar seu perfil' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'users-delete-ip',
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
    keyPrefix: 'users-delete-user',
    limit: 10,
    windowSeconds: 10 * 60,
    identifier: id,
  });
  if (!userRl.allowed) {
    return rateLimitExceededResponse(userRl.retryAfterSeconds);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('users')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Não foi possível excluir seu perfil' }, { status: 500 });
    }

    if (!data) {
      const notFoundRes = NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
      clearUserSession(notFoundRes);
      return notFoundRes;
    }

    await invalidateRealUsersMatchCache();

    const response = NextResponse.json(
      { ok: true, id: data.id },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    clearUserSession(response);
    return response;
  } catch {
    return NextResponse.json({ error: 'Não foi possível excluir seu perfil' }, { status: 500 });
  }
}
