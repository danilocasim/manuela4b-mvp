import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

/** Clears the session cookies (layout guards redirect here when an account loses access). */
export async function GET(req: NextRequest) {
  const sb = await createClient();
  await sb.auth.signOut({ scope: 'local' });
  const next = req.nextUrl.searchParams.get('next') ?? '/login';
  const e = req.nextUrl.searchParams.get('e');
  // Behind the reverse proxy req.nextUrl carries the container address, so build from APP_URL.
  const u = new URL(next.startsWith('/') && !next.startsWith('//') ? next : '/login', env().APP_URL);
  if (e) u.searchParams.set('e', e);
  return NextResponse.redirect(u, 303);
}
