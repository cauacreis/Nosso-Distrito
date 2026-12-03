import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminRejection, verifyAdminSession } from '@/lib/admin-auth';
import { buildDemoSeedRows } from '@/lib/demo-profiles';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

const ActionSchema = z.object({
  action: z.enum(['clear_demos', 'reseed_demos']),
});

export async function POST(request: Request) {
  const rl = await checkRateLimit(request, {
    keyPrefix: 'admin-demo-cleanup',
    limit: 15,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSeconds);
  }

  if (!verifyAdminSession(request)) {
    logAdminRejection(request, 'invalid_session');
    return NextResponse.json({ error: 'Sessão administrativa inválida' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Requisição inválida' }, { status: 400 });
  }

  try {
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Ação inválida' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    if (parsed.data.action === 'clear_demos') {
      const { error: delErr } = await supabase.from('users').delete().eq('is_demo', true);
      if (delErr) {
        return NextResponse.json({ error: 'Erro ao remover perfis de exemplo' }, { status: 500 });
      }

      // Invalidate cached matches for remaining real users so they immediately match real peers
      await supabase
        .from('users')
        .update({ cached_matches: null, matches_updated_at: null, matches_pool_count: 0 })
        .eq('is_demo', false);

      return NextResponse.json({ ok: true, action: 'clear_demos' });
    }

    const { count } = await supabase
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('is_demo', true);

    if ((count ?? 0) === 0) {
      const rows = buildDemoSeedRows();
      const { error: insErr } = await supabase.from('users').insert(rows);
      if (insErr) {
        return NextResponse.json({ error: 'Erro ao restaurar exemplos' }, { status: 500 });
      }
      await supabase
        .from('users')
        .update({ cached_matches: null, matches_updated_at: null, matches_pool_count: 0 })
        .eq('is_demo', false);
    }

    return NextResponse.json({ ok: true, action: 'reseed_demos' });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar limpeza de perfis' }, { status: 500 });
  }
}
