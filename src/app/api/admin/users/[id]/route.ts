import { NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/admin-auth';
import { PUBLIC_USER_SELECT } from '@/lib/match-service';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { UUID_REGEX, validateAdminProfilePayload } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const authError = await requireAdminSession(request, {
    keyPrefix: 'admin-users-mutate',
    limit: 60,
    windowSeconds: 60,
  });
  if (authError) {
    return authError;
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Identificador inválido' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Dados inválidos para atualização' }, { status: 400 });
  }

  try {
    const validated = validateAdminProfilePayload(body);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('users')
      .update({
        ...validated.data,
        cached_matches: null,
        matches_updated_at: null,
        matches_pool_count: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(PUBLIC_USER_SELECT)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Não foi possível atualizar o perfil' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    return NextResponse.json({ user: data });
  } catch {
    return NextResponse.json({ error: 'Não foi possível atualizar o perfil' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const authError = await requireAdminSession(request, {
    keyPrefix: 'admin-users-mutate',
    limit: 60,
    windowSeconds: 60,
  });
  if (authError) {
    return authError;
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Identificador inválido' }, { status: 400 });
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
      return NextResponse.json({ error: 'Não foi possível excluir o perfil' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Perfil não encontrado' }, { status: 404 });
    }

    await supabase
      .from('users')
      .update({ cached_matches: null, matches_updated_at: null, matches_pool_count: 0 })
      .eq('is_demo', false);

    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: 'Não foi possível excluir o perfil' }, { status: 500 });
  }
}
