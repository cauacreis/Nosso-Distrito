import { NextResponse, connection } from 'next/server';
import { z } from 'zod';
import { resolveMatchesForUser } from '@/lib/match-service';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import { verifyUserSession } from '@/lib/user-session';
import { UUID_REGEX } from '@/lib/validation';

const MatchBodySchema = z.object({
  userId: z.string().regex(UUID_REGEX, 'Usuário inválido'),
  force: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  await connection();
  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'match-read-ip',
    limit: 800,
    windowSeconds: 5 * 60,
  });
  if (!ipRl.allowed) {
    return rateLimitExceededResponse(ipRl.retryAfterSeconds);
  }

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId') || '';

  if (!UUID_REGEX.test(userId)) {
    return NextResponse.json({ error: 'Parâmetro userId inválido' }, { status: 400 });
  }

  if (!verifyUserSession(request, userId)) {
    return NextResponse.json({ error: 'Sessão inválida ou expirada' }, { status: 403 });
  }

  const userRl = await checkRateLimit(request, {
    keyPrefix: 'match-read-user',
    limit: 60,
    windowSeconds: 5 * 60,
    identifier: userId,
  });
  if (!userRl.allowed) {
    return rateLimitExceededResponse(userRl.retryAfterSeconds);
  }

  try {
    const result = await resolveMatchesForUser(userId, { force: false });
    if (!result.found) {
      return NextResponse.json({ error: 'Participante não encontrado' }, { status: 404 });
    }
    return NextResponse.json(
      { ...result.data, cached: result.cacheHit },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível carregar suas conexões agora. Tente novamente.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  const rl = await checkRateLimit(request, {
    keyPrefix: 'match-refresh',
    limit: 600,
    windowSeconds: 5 * 60,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSeconds);
  }

  const parsedBody = await parseJsonBodyWithLimit(request, 2048);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }
  const body = parsedBody.data;

  try {
    const parsed = MatchBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Requisição inválida' },
        { status: 400 }
      );
    }

    if (!verifyUserSession(request, parsed.data.userId)) {
      return NextResponse.json({ error: 'Sessão inválida ou expirada' }, { status: 403 });
    }

    const userRl = await checkRateLimit(request, {
      keyPrefix: 'match-refresh-user',
      limit: 12,
      windowSeconds: 5 * 60,
      identifier: parsed.data.userId,
    });
    if (!userRl.allowed) {
      return rateLimitExceededResponse(userRl.retryAfterSeconds);
    }

    const result = await resolveMatchesForUser(parsed.data.userId, {
      force: parsed.data.force,
    });

    if (!result.found) {
      return NextResponse.json({ error: 'Participante não encontrado' }, { status: 404 });
    }

    return NextResponse.json({ ...result.data, cached: result.cacheHit });
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível atualizar suas conexões agora.' },
      { status: 500 }
    );
  }
}
