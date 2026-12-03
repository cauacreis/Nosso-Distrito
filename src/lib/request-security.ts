import { NextResponse } from 'next/server';

const DEFAULT_MAX_BODY_BYTES = 16_384;

/**
 * Blocks browser-initiated cross-site state changes while allowing same-origin
 * requests (production, Vercel previews, localhost) and non-browser clients without Origin.
 */
export function verifySameOrigin(request: Request): NextResponse | null {
  const fetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return NextResponse.json(
      { error: 'Origem da requisição não autorizada' },
      { status: 403 }
    );
  }

  const originHeader = request.headers.get('origin')?.trim();
  if (!originHeader) {
    return null;
  }

  const expectedHost = (
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    ''
  )
    .split(',')[0]
    ?.trim()
    .toLowerCase();

  if (!expectedHost) {
    return null;
  }

  try {
    const originUrl = new URL(originHeader);
    if (originUrl.host.toLowerCase() !== expectedHost) {
      return NextResponse.json(
        { error: 'Origem da requisição não autorizada' },
        { status: 403 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: 'Origem da requisição inválida' },
      { status: 403 }
    );
  }

  return null;
}

/**
 * Parses a JSON body with a strict byte ceiling to prevent oversized payload abuse.
 */
export async function parseJsonBodyWithLimit(
  request: Request,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Requisição excede o tamanho máximo permitido' },
          { status: 413 }
        ),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Requisição inválida' }, { status: 400 }),
    };
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Requisição excede o tamanho máximo permitido' },
        { status: 413 }
      ),
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Requisição JSON inválida' }, { status: 400 }),
    };
  }
}
