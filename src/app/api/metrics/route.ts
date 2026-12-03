import { NextResponse, connection } from 'next/server';
import type { MatchCategoryKey } from '@/config/taxonomy';
import { logAdminRejection, verifyAdminSession } from '@/lib/admin-auth';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import type { AdminFeedbackEntry, AdminMetricsPayload, TagCountItem } from '@/lib/types';

interface MetricUserRow {
  id: string;
  name: string;
  organization: string;
  seeking_tags: string[];
  offering_tags: string[];
  open_to_meetup: boolean;
  is_demo: boolean;
}

interface MetricConnectionRow {
  id: string;
  from_user_id: string;
  to_user_id: string;
  category: MatchCategoryKey;
  status: 'initiated' | 'useful' | 'pending';
  is_useful: boolean;
  feedback_comment: string | null;
  created_at: string;
}

function tallyTags(rows: MetricUserRow[], field: 'seeking_tags' | 'offering_tags'): TagCountItem[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const tag of row[field] ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

export async function GET(request: Request) {
  await connection();
  const rl = await checkRateLimit(request, {
    keyPrefix: 'admin-metrics',
    limit: 120,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSeconds);
  }

  if (!verifyAdminSession(request)) {
    logAdminRejection(request, 'invalid_session');
    return NextResponse.json({ error: 'Sessão administrativa inválida' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();

    const [{ data: usersData, error: usersErr }, { data: connData, error: connErr }] =
      await Promise.all([
        supabase
          .from('users')
          .select('id, name, organization, seeking_tags, offering_tags, open_to_meetup, is_demo')
          .order('created_at', { ascending: false }),
        supabase
          .from('connections')
          .select('id, from_user_id, to_user_id, category, status, is_useful, feedback_comment, created_at')
          .order('created_at', { ascending: false }),
      ]);

    if (usersErr || connErr) {
      return NextResponse.json({ error: 'Erro ao carregar métricas' }, { status: 500 });
    }

    const users = (usersData ?? []) as MetricUserRow[];
    const connections = (connData ?? []) as MetricConnectionRow[];

    const realUsers = users.filter((u) => !u.is_demo);
    const demoUsers = users.filter((u) => u.is_demo);
    const userMap = new Map(users.map((u) => [u.id, u]));

    const tagSource = realUsers.length > 0 ? realUsers : users;

    const categoryCounts: Record<MatchCategoryKey, number> = {
      direct_matches: 0,
      facilitators: 0,
      synergies: 0,
    };

    let registeredConnections = 0;
    let usefulConnections = 0;

    for (const conn of connections) {
      if (conn.category in categoryCounts) {
        categoryCounts[conn.category] += 1;
      }
      if (conn.status !== 'initiated') {
        registeredConnections += 1;
      }
      if (conn.is_useful || conn.status === 'useful') {
        usefulConnections += 1;
      }
    }

    const positiveFeedback: AdminFeedbackEntry[] = connections
      .filter((c) => c.is_useful || c.status === 'useful' || Boolean(c.feedback_comment?.trim()))
      .slice(0, 30)
      .map((c) => {
        const from = userMap.get(c.from_user_id);
        const to = userMap.get(c.to_user_id);
        return {
          id: c.id,
          category: c.category,
          status: c.status,
          is_useful: c.is_useful,
          feedback_comment: c.feedback_comment,
          created_at: c.created_at,
          from_name: from?.name || 'Participante',
          from_organization: from?.organization || '',
          to_name: to?.name || 'Participante',
          to_organization: to?.organization || '',
        };
      });

    const payload: AdminMetricsPayload = {
      totalRealUsers: realUsers.length,
      totalDemoUsers: demoUsers.length,
      totalActiveUsers: realUsers.length > 0 ? realUsers.length : users.length,
      meetupOpenCount: tagSource.filter((u) => u.open_to_meetup).length,
      initiatedConnections: connections.length,
      registeredConnections,
      usefulConnections,
      usefulRate:
        registeredConnections > 0
          ? Math.round((usefulConnections / registeredConnections) * 100)
          : 0,
      categoryCounts,
      topSeeking: tallyTags(tagSource, 'seeking_tags'),
      topOffering: tallyTags(tagSource, 'offering_tags'),
      positiveFeedback,
      updatedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Erro ao carregar métricas' }, { status: 500 });
  }
}
