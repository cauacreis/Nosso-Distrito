import { metric } from '@vercel/functions';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { generateEcosystemMatches } from '@/lib/ai-matcher';
import type {
  ConnectionSummary,
  EnrichedMatchItem,
  EnrichedMatchResponse,
  MatchItem,
  MatchResult,
  PublicUserCard,
  UserProfile,
} from '@/lib/types';

export const PUBLIC_USER_SELECT =
  'id, name, organization, contact_info, contact_type, seeking_tags, seeking_note, seeking, offering_tags, offering_note, offering, context, open_to_meetup, is_demo, created_at, updated_at';

const CACHE_TTL_MS = 15 * 60 * 1000;
const FORCE_COOLDOWN_MS = 8 * 1000;

interface UserRowWithCache extends UserProfile {
  cached_matches: MatchResult | null;
  matches_updated_at: string | null;
  matches_pool_count: number;
}

function toPublicCard(u: UserProfile): PublicUserCard {
  return {
    id: u.id,
    name: u.name,
    organization: u.organization,
    contact_info: u.contact_info,
    contact_type: u.contact_type,
    seeking_tags: u.seeking_tags,
    offering_tags: u.offering_tags,
    context: u.context,
    open_to_meetup: u.open_to_meetup,
    is_demo: u.is_demo,
  };
}

function stripCacheFields(row: UserRowWithCache): UserProfile {
  return {
    id: row.id,
    name: row.name,
    organization: row.organization,
    contact_info: row.contact_info,
    contact_type: row.contact_type,
    seeking_tags: row.seeking_tags,
    seeking_note: row.seeking_note,
    seeking: row.seeking,
    offering_tags: row.offering_tags,
    offering_note: row.offering_note,
    offering: row.offering,
    context: row.context,
    open_to_meetup: row.open_to_meetup,
    is_demo: row.is_demo,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function isCacheUsable(cached: MatchResult | null, poolIds: Set<string>): cached is MatchResult {
  if (!cached || typeof cached !== 'object') return false;
  const buckets = [cached.direct_matches, cached.facilitators, cached.synergies];
  if (buckets.some((b) => !Array.isArray(b))) return false;
  const total = buckets.reduce((sum, b) => sum + b.length, 0);
  if (total === 0 && poolIds.size > 0) return false;
  // Every cached user_id must still belong to the active pool
  return buckets.every((bucket) => bucket.every((item) => poolIds.has(item.user_id)));
}

export async function resolveMatchesForUser(
  userId: string,
  options: { force?: boolean } = {}
): Promise<
  | { found: false }
  | { found: true; data: EnrichedMatchResponse; cacheHit: boolean }
> {
  const startedAt = performance.now();
  const force = Boolean(options.force);
  const supabase = getSupabaseAdmin();

  const { data: userRow, error: userErr } = await supabase
    .from('users')
    .select(`${PUBLIC_USER_SELECT}, cached_matches, matches_updated_at, matches_pool_count`)
    .eq('id', userId)
    .maybeSingle<UserRowWithCache>();

  if (userErr) {
    metric('nosso_distrito.match_request', 1, { provider: 'db', outcome: 'error' });
    throw new Error(`Erro ao carregar usuário: ${userErr.message}`);
  }

  if (!userRow) {
    return { found: false };
  }

  const { data: allOthersRaw, error: othersErr } = await supabase
    .from('users')
    .select(PUBLIC_USER_SELECT)
    .neq('id', userId)
    .order('is_demo', { ascending: true })
    .order('created_at', { ascending: false })
    .limit(120);

  if (othersErr) {
    metric('nosso_distrito.match_request', 1, { provider: 'db', outcome: 'error' });
    throw new Error(`Erro ao listar participantes: ${othersErr.message}`);
  }

  const allOthers = (allOthersRaw ?? []) as UserProfile[];
  const realOthers = allOthers.filter((u) => !u.is_demo);
  const demoOthers = allOthers.filter((u) => u.is_demo);

  const usingDemoFallback = realOthers.length < 6 && demoOthers.length > 0;
  const pool = usingDemoFallback ? [...realOthers, ...demoOthers] : realOthers;
  const poolIds = new Set(pool.map((u) => u.id));
  const poolMap = new Map(pool.map((u) => [u.id, u]));

  const updatedMs = userRow.matches_updated_at ? new Date(userRow.matches_updated_at).getTime() : 0;
  const ageMs = Date.now() - updatedMs;
  const poolUnchanged = userRow.matches_pool_count === pool.length;
  const cachedMatches = userRow.cached_matches;

  let matchResult: MatchResult;
  let providerLabel: string = 'cache';
  let cacheHit = false;
  let effectiveUpdatedAt = userRow.matches_updated_at || new Date().toISOString();

  if (
    cachedMatches &&
    isCacheUsable(cachedMatches, poolIds) &&
    poolUnchanged &&
    ((!force && ageMs < CACHE_TTL_MS) || (force && ageMs < FORCE_COOLDOWN_MS))
  ) {
    matchResult = cachedMatches;
    cacheHit = true;
  } else {
    const cleanUser = stripCacheFields(userRow);
    const generated = await generateEcosystemMatches(cleanUser, pool);
    matchResult = generated.matches;
    providerLabel = generated.provider;
    effectiveUpdatedAt = new Date().toISOString();

    await supabase
      .from('users')
      .update({
        cached_matches: matchResult,
        matches_updated_at: effectiveUpdatedAt,
        matches_pool_count: pool.length,
      })
      .eq('id', userId);
  }

  const { data: connRows } = await supabase
    .from('connections')
    .select('id, from_user_id, to_user_id, category, status, is_useful, feedback_comment, created_at, updated_at')
    .eq('from_user_id', userId);

  const connByTarget = new Map<string, ConnectionSummary>(
    ((connRows ?? []) as ConnectionSummary[]).map((c) => [c.to_user_id, c])
  );

  const enrichBucket = (items: MatchItem[]): EnrichedMatchItem[] => {
    const enriched: EnrichedMatchItem[] = [];
    for (const item of items) {
      const target = poolMap.get(item.user_id);
      if (!target) continue;
      enriched.push({
        user_id: item.user_id,
        reason: item.reason,
        user: toPublicCard(target),
        existing_connection: connByTarget.get(item.user_id) ?? null,
      });
    }
    return enriched;
  };

  metric('nosso_distrito.match_request', 1, {
    provider: providerLabel,
    outcome: 'success',
  });
  metric('nosso_distrito.match_duration_ms', Math.round(performance.now() - startedAt), {
    provider: providerLabel,
  });

  const realCountTotal = realOthers.length + (userRow.is_demo ? 0 : 1);

  return {
    found: true,
    cacheHit,
    data: {
      currentUser: stripCacheFields(userRow),
      matches: {
        direct_matches: enrichBucket(matchResult.direct_matches),
        facilitators: enrichBucket(matchResult.facilitators),
        synergies: enrichBucket(matchResult.synergies),
      },
      poolStats: {
        totalParticipants: pool.length + 1,
        realParticipants: realCountTotal,
        usingDemoFallback,
        updatedAt: effectiveUpdatedAt,
      },
    },
  };
}
