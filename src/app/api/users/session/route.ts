import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/request-security';
import { clearUserSession } from '@/lib/user-session';

export async function DELETE(request: Request) {
  const originErr = verifySameOrigin(request);
  if (originErr) {
    return originErr;
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  clearUserSession(response);
  return response;
}
