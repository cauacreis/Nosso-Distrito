import { NextResponse, connection } from 'next/server';
import { requireAdminSession } from '@/lib/admin-auth';
import { PUBLIC_USER_SELECT } from '@/lib/match-service';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export async function GET(request: Request) {
  await connection();

  const authError = await requireAdminSession(request, {
    keyPrefix: 'admin-users-list',
    limit: 120,
    windowSeconds: 60,
  });
  if (authError) {
    return authError;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('users')
      .select(PUBLIC_USER_SELECT)
      .order('is_demo', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      return NextResponse.json({ error: 'Erro ao listar participantes' }, { status: 500 });
    }

    return NextResponse.json(
      { users: data ?? [] },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Erro ao listar participantes' }, { status: 500 });
  }
}
