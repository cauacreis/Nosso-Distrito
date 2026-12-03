import { NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeContact } from '@/lib/contact';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import {
  hashHandoffCode,
  isMissingMigrationError,
  normalizeAccessPinInput,
  normalizeHandoffCodeInput,
  verifyAccessPin,
  verifyHandoffToken,
} from '@/lib/user-access';
import { isUserSessionConfigured, issueUserSession } from '@/lib/user-session';

const LoginRequestSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('pin'),
    contact_info: z.string().trim().min(4).max(200),
    pin: z.string().min(1).max(64),
  }),
  z.object({
    mode: z.literal('code'),
    code: z.string().trim().min(4).max(20),
  }),
  z.object({
    mode: z.literal('token'),
    token: z.string().trim().min(10).max(1024),
  }),
]);

interface PinLoginUserRow {
  id: string;
  name: string;
  access_pin_hash: string | null;
}

export async function POST(request: Request) {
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
    keyPrefix: 'users-login-ip',
    limit: 30,
    windowSeconds: 15 * 60,
  });
  if (!ipRl.allowed) {
    return rateLimitExceededResponse(ipRl.retryAfterSeconds);
  }

  const parsedBody = await parseJsonBodyWithLimit(request, 2048);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  const parsed = LoginRequestSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Confira os dados informados para entrar.' },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();

  try {
    if (parsed.data.mode === 'pin') {
      const contact = normalizeContact(parsed.data.contact_info);
      if (!contact.ok) {
        return NextResponse.json({ error: contact.error }, { status: 400 });
      }

      const pinInput = normalizeAccessPinInput(parsed.data.pin);
      if (!pinInput.ok) {
        return NextResponse.json({ error: 'Contato ou PIN inválido' }, { status: 401 });
      }

      const subjectRl = await checkRateLimit(request, {
        keyPrefix: 'users-login-contact',
        limit: 8,
        windowSeconds: 15 * 60,
        identifier: contact.normalized,
      });
      if (!subjectRl.allowed) {
        return rateLimitExceededResponse(subjectRl.retryAfterSeconds);
      }

      const { data: candidates, error } = await supabase
        .from('users')
        .select('id, name, access_pin_hash')
        .eq('is_demo', false)
        .eq('contact_info', contact.normalized)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        if (isMissingMigrationError(error)) {
          return NextResponse.json(
            { error: 'Login por PIN aguardando execução da migração no Supabase.' },
            { status: 503 }
          );
        }
        return NextResponse.json({ error: 'Erro ao validar acesso' }, { status: 500 });
      }

      const rows = (candidates ?? []) as PinLoginUserRow[];
      if (rows.length === 0) {
        return NextResponse.json({ error: 'Contato ou PIN inválido' }, { status: 401 });
      }

      const rowsWithPin = rows.filter((r) => Boolean(r.access_pin_hash));
      if (rowsWithPin.length === 0) {
        return NextResponse.json(
          {
            error:
              'Este perfil ainda não possui um PIN cadastrado. Use o QR Code do outro aparelho ou defina um PIN dentro do perfil.',
          },
          { status: 401 }
        );
      }

      const matched = rowsWithPin.find((r) => verifyAccessPin(pinInput.pin, r.access_pin_hash));
      if (!matched) {
        return NextResponse.json({ error: 'Contato ou PIN inválido' }, { status: 401 });
      }

      const response = NextResponse.json(
        { userId: matched.id, name: matched.name },
        { headers: { 'Cache-Control': 'no-store' } }
      );
      issueUserSession(response, matched.id);
      return response;
    }

    if (parsed.data.mode === 'code') {
      const normalizedCode = normalizeHandoffCodeInput(parsed.data.code);
      if (normalizedCode.length !== 6) {
        return NextResponse.json(
          { error: 'Digite o código de 6 caracteres gerado no outro aparelho.' },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const { data: redeemed, error: redeemErr } = await supabase
        .from('user_handoffs')
        .update({ used_at: nowIso })
        .eq('code_hash', hashHandoffCode(normalizedCode))
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .select('user_id')
        .maybeSingle<{ user_id: string }>();

      if (redeemErr) {
        if (isMissingMigrationError(redeemErr)) {
          return NextResponse.json(
            { error: 'Código curto aguardando migração do banco; use a leitura por QR Code.' },
            { status: 503 }
          );
        }
        return NextResponse.json({ error: 'Não foi possível validar o código agora.' }, { status: 500 });
      }

      if (!redeemed?.user_id) {
        return NextResponse.json(
          { error: 'Código inválido, expirado ou já utilizado. Gere um novo no outro aparelho.' },
          { status: 401 }
        );
      }

      const { data: userRow } = await supabase
        .from('users')
        .select('id, name')
        .eq('id', redeemed.user_id)
        .eq('is_demo', false)
        .maybeSingle<{ id: string; name: string }>();

      if (!userRow) {
        return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
      }

      const response = NextResponse.json(
        { userId: userRow.id, name: userRow.name },
        { headers: { 'Cache-Control': 'no-store' } }
      );
      issueUserSession(response, userRow.id);
      return response;
    }

    // mode === 'token' (QR Code scan)
    const tokenResult = verifyHandoffToken(parsed.data.token);
    if (!tokenResult.ok) {
      return NextResponse.json(
        { error: 'Link de acesso inválido ou expirado. Gere um novo QR Code no outro aparelho.' },
        { status: 401 }
      );
    }

    if (tokenResult.jti) {
      const nowIso = new Date().toISOString();
      const { data: redeemed, error: redeemErr } = await supabase
        .from('user_handoffs')
        .update({ used_at: nowIso })
        .eq('id', tokenResult.jti)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .select('user_id')
        .maybeSingle<{ user_id: string }>();

      if (redeemErr && !isMissingMigrationError(redeemErr)) {
        return NextResponse.json({ error: 'Erro ao validar link de acesso' }, { status: 500 });
      }

      if (!redeemErr && !redeemed) {
        return NextResponse.json(
          { error: 'Este QR Code já foi utilizado ou expirou. Gere outro no primeiro aparelho.' },
          { status: 401 }
        );
      }
    }

    const { data: userRow } = await supabase
      .from('users')
      .select('id, name')
      .eq('id', tokenResult.userId)
      .eq('is_demo', false)
      .maybeSingle<{ id: string; name: string }>();

    if (!userRow) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    const response = NextResponse.json(
      { userId: userRow.id, name: userRow.name },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    issueUserSession(response, userRow.id);
    return response;
  } catch {
    return NextResponse.json({ error: 'Erro interno ao autenticar' }, { status: 500 });
  }
}
