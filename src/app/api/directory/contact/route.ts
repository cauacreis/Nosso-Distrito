import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildContactHref, getContactDisplayLabel } from '@/lib/contact';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { parseJsonBodyWithLimit, verifySameOrigin } from '@/lib/request-security';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import type { ContactType } from '@/lib/types';
import { verifyUserSession } from '@/lib/user-session';
import { UUID_REGEX } from '@/lib/validation';

const DirectoryContactRequestSchema = z.object({
  userId: z.string().regex(UUID_REGEX, 'Usuário inválido'),
  targetUserId: z.string().regex(UUID_REGEX, 'Participante inválido'),
});

interface ContactLookupRow {
  id: string;
  name: string;
  contact_info: string;
  contact_type: ContactType;
  open_to_meetup: boolean;
  is_demo: boolean;
}

export async function POST(request: Request) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  // Shared venue-Wi-Fi ceiling; per-user limit below protects against contact scraping
  const ipRl = await checkRateLimit(request, {
    keyPrefix: 'directory-contact-ip',
    limit: 600,
    windowSeconds: 10 * 60,
  });
  if (!ipRl.allowed) {
    return rateLimitExceededResponse(ipRl.retryAfterSeconds);
  }

  const parsedBody = await parseJsonBodyWithLimit(request, 2048);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }
  const body = parsedBody.data;

  try {
    const parsed = DirectoryContactRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Requisição inválida' },
        { status: 400 }
      );
    }

    const { userId, targetUserId } = parsed.data;
    if (!verifyUserSession(request, userId)) {
      return NextResponse.json({ error: 'Sessão inválida ou expirada' }, { status: 403 });
    }

    if (userId === targetUserId) {
      return NextResponse.json({ error: 'Participante inválido' }, { status: 400 });
    }

    const userRl = await checkRateLimit(request, {
      keyPrefix: 'directory-contact-user',
      limit: 20,
      windowSeconds: 10 * 60,
      identifier: userId,
    });
    if (!userRl.allowed) {
      return rateLimitExceededResponse(userRl.retryAfterSeconds);
    }

    const supabase = getSupabaseAdmin();
    const [{ data: currentUser, error: currentErr }, { data: targetUser, error: targetErr }] =
      await Promise.all([
        supabase
          .from('users')
          .select('id, name, is_demo')
          .eq('id', userId)
          .eq('is_demo', false)
          .maybeSingle<{ id: string; name: string; is_demo: boolean }>(),
        supabase
          .from('users')
          .select('id, name, contact_info, contact_type, open_to_meetup, is_demo')
          .eq('id', targetUserId)
          .eq('is_demo', false)
          .maybeSingle<ContactLookupRow>(),
      ]);

    if (currentErr || targetErr) {
      return NextResponse.json({ error: 'Erro ao consultar contato' }, { status: 500 });
    }

    if (!currentUser || !targetUser) {
      return NextResponse.json({ error: 'Participante não encontrado' }, { status: 404 });
    }

    const contactHref = buildContactHref(targetUser, currentUser.name);
    if (!contactHref) {
      return NextResponse.json({ error: 'Contato indisponível para este perfil' }, { status: 404 });
    }

    return NextResponse.json(
      {
        contact_href: contactHref,
        contact_type: targetUser.contact_type,
        contact_label: getContactDisplayLabel(targetUser.contact_info, targetUser.contact_type),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Não foi possível carregar o contato agora.' }, { status: 500 });
  }
}
