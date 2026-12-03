import { NextResponse } from 'next/server';

interface RateLimitOptions {
  keyPrefix: string;
  limit: number;
  windowSeconds: number;
  identifier?: string;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

/**
 * In-memory fallback store.
 * Limitation: in serverless environments (e.g. Vercel Functions), state is isolated per
 * warm instance. Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for
 * distributed rate limiting across all instances.
 */
const memoryStore = new Map<string, MemoryBucket>();
const MAX_MEMORY_ENTRIES = 5_000;
const SAFE_IP_RE = /^[a-fA-F0-9.:]{3,64}$/;
const SAFE_ID_RE = /[^a-zA-Z0-9_-]/g;

function normalizeIpCandidate(raw: string | null): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim();
  if (!first) return null;
  return SAFE_IP_RE.test(first) ? first.toLowerCase() : null;
}

export function getClientIp(request: Request): string {
  return (
    normalizeIpCandidate(request.headers.get('x-vercel-forwarded-for')) ||
    normalizeIpCandidate(request.headers.get('x-real-ip')) ||
    normalizeIpCandidate(request.headers.get('x-forwarded-for')) ||
    'unknown'
  );
}

function checkMemoryRateLimit(key: string, limit: number, windowSeconds: number): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
    for (const [entryKey, bucket] of memoryStore.entries()) {
      if (bucket.resetAt <= now) {
        memoryStore.delete(entryKey);
      }
    }
    // Bound memory even if all buckets are active within the window
    while (memoryStore.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey === undefined) break;
      memoryStore.delete(oldestKey);
    }
  }

  const existing = memoryStore.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: windowSeconds };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds,
  };
}

async function checkUpstashRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;

  try {
    const baseUrl = url.replace(/\/$/, '');
    const res = await fetch(`${baseUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['SET', key, '0', 'EX', windowSeconds, 'NX'],
        ['INCR', key],
        ['TTL', key],
      ]),
      signal: AbortSignal.timeout(1500),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: number | string | null }>;
    const count = Number(data[1]?.result ?? 1);
    let ttl = Number(data[2]?.result ?? windowSeconds);

    if (ttl < 0) {
      await fetch(`${baseUrl}/expire/${encodeURIComponent(key)}/${windowSeconds}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined);
      ttl = windowSeconds;
    }

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: Math.max(1, ttl),
    };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  request: Request,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const subject = options.identifier
    ? options.identifier.replace(SAFE_ID_RE, '').slice(0, 64) || 'unknown'
    : getClientIp(request);
  const prefix = options.keyPrefix.replace(SAFE_ID_RE, '').slice(0, 40) || 'default';
  const key = `rl:${prefix}:${subject}`;

  const distributed = await checkUpstashRateLimit(key, options.limit, options.windowSeconds);
  if (distributed) {
    return distributed;
  }

  return checkMemoryRateLimit(key, options.limit, options.windowSeconds);
}

export function rateLimitExceededResponse(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: 'Muitas requisições. Aguarde alguns instantes e tente novamente.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        'Cache-Control': 'no-store',
      },
    }
  );
}
